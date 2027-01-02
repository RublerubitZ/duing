package com.duing.domain.interview.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.application.entity.Application;
import com.duing.domain.club.entity.Club;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.interview.controller.InterviewControllerTestSupport;
import com.duing.domain.interview.entity.InterviewRound;
import com.duing.domain.interview.entity.InterviewRoundMember;
import com.duing.domain.interview.entity.InterviewSchedule;
import com.duing.domain.interview.entity.InterviewSlot;
import com.duing.domain.interview.entity.RoundMemberStatus;
import com.duing.domain.interview.entity.RoundStatus;
import com.duing.domain.interview.repository.InterviewScheduleRepository;
import com.duing.domain.interview.repository.InterviewSlotRepository;
import com.duing.domain.interview.service.dto.command.CreateInterviewSlotsCommand;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.user.entity.User;
import com.zaxxer.hikari.HikariDataSource;
import jakarta.persistence.EntityManagerFactory;
import java.sql.Connection;
import java.time.Duration;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 면접 동작 하나가 여러 지원자에게 알림을 보낼 때 — DB 왕복이 인원수만큼 늘지 않고, 연결을 겹쳐 쥐지 않으며,
 * 알림 저장 실패가 원래 요청과 다른 사람의 알림으로 번지지 않는다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class InterviewBulkNotificationTest extends InterviewControllerTestSupport {

    private enum Action {
        REQUEST(RoundStatus.DRAFT, RoundMemberStatus.INVITED),
        REMIND(RoundStatus.COLLECTING, RoundMemberStatus.INVITED),
        REINVITE(RoundStatus.COLLECTING, RoundMemberStatus.NO_AVAILABLE_SLOT),
        CONFIRM(RoundStatus.ASSIGNING, RoundMemberStatus.RESPONDED),
        CANCEL(RoundStatus.COLLECTING, RoundMemberStatus.RESPONDED);

        private final RoundStatus roundStatus;
        private final RoundMemberStatus memberStatus;

        Action(RoundStatus roundStatus, RoundMemberStatus memberStatus) {
            this.roundStatus = roundStatus;
            this.memberStatus = memberStatus;
        }
    }

    private record Scenario(Action action, Long leaderId, Long roundId, Long slotId, List<Application> applications) {

        private List<Long> applicantIds() {
            return applications.stream().map(application -> application.getUser().getId()).toList();
        }
    }

    @Autowired private InterviewRoundService interviewRoundService;
    @Autowired private InterviewSlotService interviewSlotService;
    @Autowired private InterviewAssignmentService interviewAssignmentService;
    @Autowired private InterviewSlotRepository interviewSlotRepository;
    @Autowired private InterviewScheduleRepository interviewScheduleRepository;
    @Autowired private EntityManagerFactory entityManagerFactory;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private HikariDataSource dataSource;
    @Autowired private TransactionTemplate transactionTemplate;

    // ── 헬퍼 ────────────────────────────────────────────────────────────────────

    private Scenario prepare(Action action, int memberCount) {
        User leader = saveUser("리더");
        Club club = saveActiveClub("묶음동아리");
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        Recruitment recruitment = saveInterviewRecruitment(club, "묶음모집");

        InterviewRound round = InterviewRound.create(
                recruitment.getId(), "1차 면접", LocalDateTime.now().plusDays(3), null);
        ReflectionTestUtils.setField(round, "status", action.roundStatus);
        interviewRoundRepository.save(round);
        InterviewSlot slot = interviewSlotRepository.save(InterviewSlot.create(
                round.getId(), slotStart(10), slotStart(10).plusMinutes(30), memberCount));

        List<Application> applications = new ArrayList<>();
        for (int index = 0; index < memberCount; index++) {
            Application application = saveInterviewPendingApplication(recruitment, "지원자");
            InterviewRoundMember member = InterviewRoundMember.invite(round.getId(), application.getId());
            ReflectionTestUtils.setField(member, "status", action.memberStatus);
            interviewRoundMemberRepository.save(member);
            if (action == Action.CONFIRM) {
                interviewScheduleRepository.save(InterviewSchedule.create(
                        application.getId(), slot.getId(), round.getId(), LocalDateTime.now()));
            }
            applications.add(application);
        }
        return new Scenario(action, leader.getId(), round.getId(), slot.getId(), applications);
    }

    private static LocalDateTime slotStart(int daysLater) {
        return LocalDateTime.now().plusDays(daysLater).truncatedTo(ChronoUnit.HOURS);
    }

    private void run(Scenario scenario) {
        switch (scenario.action()) {
            case REQUEST -> interviewRoundService.requestAvailability(scenario.roundId(), scenario.leaderId());
            case REMIND -> interviewRoundService.remind(scenario.roundId(), scenario.leaderId());
            case REINVITE -> interviewSlotService.createSlots(new CreateInterviewSlotsCommand(
                    scenario.roundId(), scenario.leaderId(), List.of(new CreateInterviewSlotsCommand.SlotItem(
                            slotStart(11), slotStart(11).plusMinutes(30), 1))));
            case CONFIRM -> interviewAssignmentService.confirmRound(scenario.roundId(), false, scenario.leaderId());
            case CANCEL -> interviewRoundService.cancelRound(scenario.roundId(), null, scenario.leaderId());
        }
    }

    /** 알림을 받은 사람(한 사람이 두 번 받으면 두 번 나온다). */
    private List<Long> notifiedUserIds() {
        return jdbcTemplate.queryForList("SELECT user_id FROM notification", Long.class);
    }

    /** 저장기는 JDBC 로 넣어 Hibernate 통계에 잡히지 않는다 — 한 트랜잭션의 한 문장이 넣은 행은 (xmin, cmin) 이 같다. */
    private long notificationInsertCount() {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(DISTINCT (xmin::text, cmin::text)) FROM notification", Long.class);
    }

    private long statementsOf(Scenario scenario) {
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        statistics.clear();
        run(scenario);
        long statementCount = statistics.getPrepareStatementCount();
        statistics.setStatisticsEnabled(false);
        return statementCount;
    }

    /** 이 사용자(들)의 알림 INSERT 를 DB 가 거부하게 만든다 — null 이면 모두 거부한다. */
    private void rejectingNotificationsOf(Long userId, Runnable action) {
        jdbcTemplate.execute("""
                CREATE FUNCTION reject_notification() RETURNS trigger LANGUAGE plpgsql AS
                $$ BEGIN RAISE EXCEPTION 'injected notification failure'; END $$""");
        jdbcTemplate.execute("CREATE TRIGGER reject_notification BEFORE INSERT ON notification FOR EACH ROW "
                + (userId == null ? "" : "WHEN (NEW.user_id = " + userId + ") ")
                + "EXECUTE FUNCTION reject_notification()");
        try {
            action.run();
        } finally {
            jdbcTemplate.execute("DROP FUNCTION reject_notification() CASCADE");
        }
    }

    // ── 테스트 ───────────────────────────────────────────────────────────────────

    @ParameterizedTest
    @EnumSource(Action.class)
    @DisplayName("라운드 인원이 네 배가 되어도 요청·재알림·재초대·확정·취소에 드는 DB 문장 수는 그대로이고 전원이 알림을 한 번씩 받는다")
    void statementCountDoesNotGrowWithMembers(Action action) {
        Scenario small = prepare(action, 3);
        Scenario large = prepare(action, 12);

        long smallStatements = statementsOf(small);
        long largeStatements = statementsOf(large);

        assertThat(largeStatements).isEqualTo(smallStatements);
        assertThat(notificationInsertCount()).isEqualTo(2);
        List<Long> expectedUserIds = new ArrayList<>(small.applicantIds());
        expectedUserIds.addAll(large.applicantIds());
        assertThat(notifiedUserIds()).containsExactlyInAnyOrderElementsOf(expectedUserIds);
    }

    @ParameterizedTest
    @EnumSource(Action.class)
    @DisplayName("연결 풀에 연결이 하나만 남아 있어도 요청이 기다리지 않고 끝나고 전원의 알림이 저장된다")
    void worksWithSingleAvailableConnection(Action action) throws Exception {
        Scenario scenario = prepare(action, 3);

        Duration elapsed = withAvailableConnections(1, () -> run(scenario));

        assertThat(elapsed).isLessThan(Duration.ofSeconds(2));
        assertThat(notifiedUserIds()).containsExactlyInAnyOrderElementsOf(scenario.applicantIds());
    }

    @Test
    @DisplayName("연결 풀에 연결이 하나만 남아 있어도 확정된 면접의 일정 변경이 기다리지 않고 끝나고 변경 알림이 저장된다")
    void rescheduleWorksWithSingleAvailableConnection() throws Exception {
        Scenario scenario = prepare(Action.CONFIRM, 1);
        run(scenario);
        jdbcTemplate.update("DELETE FROM notification");
        InterviewSlot newSlot = interviewSlotRepository.save(InterviewSlot.create(
                scenario.roundId(), slotStart(12), slotStart(12).plusMinutes(30), 1));
        Long memberId = interviewRoundMemberRepository.findByRoundIdAndApplicationId(
                scenario.roundId(), scenario.applications().getFirst().getId()).orElseThrow().getId();

        Duration elapsed = withAvailableConnections(1, () -> interviewAssignmentService.assignSchedule(
                scenario.roundId(), memberId, newSlot.getId(), null, scenario.leaderId()));

        assertThat(elapsed).isLessThan(Duration.ofSeconds(2));
        assertThat(notifiedUserIds()).containsExactlyElementsOf(scenario.applicantIds());
    }

    /** 연결을 이만큼만 남기고 풀을 점유한 채 실행한다. 모자라면 3초 뒤 실패하게 대기 시간을 줄인다. */
    private Duration withAvailableConnections(int available, Runnable action) throws Exception {
        long originalTimeout = dataSource.getConnectionTimeout();
        List<Connection> occupied = new ArrayList<>();
        try {
            for (int index = 0; index < dataSource.getMaximumPoolSize() - available; index++) {
                occupied.add(dataSource.getConnection());
            }
            dataSource.setConnectionTimeout(3_000);
            long startedAt = System.nanoTime();
            action.run();
            return Duration.ofNanos(System.nanoTime() - startedAt);
        } finally {
            dataSource.setConnectionTimeout(originalTimeout);
            for (Connection connection : occupied) {
                connection.close();
            }
        }
    }

    @ParameterizedTest
    @ValueSource(ints = {12, 20})
    @DisplayName("연결이 10개일 때 12곳·20곳이 동시에 눌러도 서로의 연결을 기다리지 않고 모두 끝나며 전원이 알림을 받는다")
    void simultaneousActionsMoreThanPoolSizeDoNotStarve(int roundCount) throws Exception {
        List<Scenario> scenarios = new ArrayList<>();
        for (int index = 0; index < roundCount; index++) {
            scenarios.add(prepare(Action.values()[index % Action.values().length], 3));
        }
        CyclicBarrier startLine = new CyclicBarrier(roundCount);
        List<Future<?>> results = new ArrayList<>();

        Duration elapsed;
        try (ExecutorService executor = Executors.newFixedThreadPool(roundCount)) {
            elapsed = withAvailableConnections(10, () -> {
                for (Scenario scenario : scenarios) {
                    results.add(executor.submit(() -> {
                        startLine.await(10, TimeUnit.SECONDS);
                        run(scenario);
                        return null;
                    }));
                }
                for (Future<?> result : results) {
                    assertThatCode(() -> result.get(60, TimeUnit.SECONDS)).doesNotThrowAnyException();
                }
            });
        }

        // 연결이 모자라면 위에서 3초 대기 끝의 예외나 빠진 알림으로 드러난다 — 시간은 느린 CI 에서도 멈춤과 구분되게 넉넉히 둔다.
        assertThat(elapsed).isLessThan(Duration.ofSeconds(10));
        assertThat(notifiedUserIds()).containsExactlyInAnyOrderElementsOf(
                scenarios.stream().flatMap(scenario -> scenario.applicantIds().stream()).toList());
    }

    @ParameterizedTest
    @EnumSource(Action.class)
    @DisplayName("한 사람의 알림을 DB 가 거부해도 요청은 성공하고 나머지 사람은 모두 알림을 받는다")
    void oneRejectedApplicantDoesNotBlockOthers(Action action) {
        Scenario scenario = prepare(action, 5);
        Long rejectedUserId = scenario.applicantIds().get(2);

        rejectingNotificationsOf(rejectedUserId, () -> run(scenario));

        assertThat(notifiedUserIds()).hasSize(4).doesNotContain(rejectedUserId)
                .isSubsetOf(scenario.applicantIds());
    }

    @Test
    @DisplayName("알림 저장이 모두 실패해도 확정은 그대로 성공하고 라운드와 멤버 상태가 남는다")
    void confirmSucceedsWhenEveryNotificationFails() {
        Scenario scenario = prepare(Action.CONFIRM, 3);

        rejectingNotificationsOf(null, () -> run(scenario));

        assertThat(notifiedUserIds()).isEmpty();
        InterviewRound confirmed = interviewRoundRepository.findById(scenario.roundId()).orElseThrow();
        assertThat(confirmed.getStatus()).isEqualTo(RoundStatus.SCHEDULED);
        assertThat(confirmed.getVersion()).isEqualTo(1);
        assertThat(interviewRoundMemberRepository.findByRoundIdAndStatus(
                scenario.roundId(), RoundMemberStatus.ASSIGNED)).hasSize(3);
    }

    @ParameterizedTest
    @EnumSource(Action.class)
    @DisplayName("알림 받을 사람을 찾는 조회가 DB 오류로 실패해도 요청은 그대로 성공하고 알림만 빠진다")
    void actionSucceedsWhenTargetLookupFails(Action action) {
        Scenario scenario = prepare(action, 3);

        transactionTemplate.executeWithoutResult(status -> {
            run(scenario);
            // 요청의 조회가 끝난 뒤, 커밋 직전 조회만 실패하게 한다 — 임시 테이블이 진짜 club 을 가려 이름 열을 찾지 못한다.
            jdbcTemplate.execute("CREATE TEMPORARY TABLE club () ON COMMIT DROP");
        });

        assertThat(notifiedUserIds()).isEmpty();
        assertThat(interviewRoundRepository.findById(scenario.roundId()).orElseThrow().getVersion()).isEqualTo(1);
    }

    @Test
    @DisplayName("원래 작업을 쓴 뒤 트랜잭션이 망가졌으면 확정이 조용히 사라진 채 성공하지 않고 예외로 끝난다")
    void brokenTransactionDoesNotEndAsSuccess() {
        Scenario scenario = prepare(Action.CONFIRM, 3);

        assertThatThrownBy(() -> transactionTemplate.executeWithoutResult(status -> {
            run(scenario);
            interviewRoundRepository.flush();
            assertThatThrownBy(() -> jdbcTemplate.execute("SELECT 1/0")).isInstanceOf(DataAccessException.class);
        })).hasStackTraceContaining("current transaction is aborted");

        assertThat(interviewRoundRepository.findById(scenario.roundId()).orElseThrow().getStatus())
                .isEqualTo(RoundStatus.ASSIGNING);
    }

    @Test
    @DisplayName("커밋 직전에 드러난 라운드 버전 충돌은 알림 실패로 삼켜지지 않고 요청이 그대로 실패하며 알림도 남지 않는다")
    void versionConflictStillFailsTheRequest() {
        Scenario scenario = prepare(Action.REMIND, 3);

        assertThatThrownBy(() -> transactionTemplate.executeWithoutResult(status -> {
            run(scenario);
            CompletableFuture.runAsync(() -> jdbcTemplate.update(
                    "UPDATE interview_round SET version = version + 1 WHERE id = ?", scenario.roundId())).join();
        })).isInstanceOf(ObjectOptimisticLockingFailureException.class);

        assertThat(notifiedUserIds()).isEmpty();
    }

    @ParameterizedTest
    @EnumSource(value = Action.class, names = {"CONFIRM", "REINVITE"})
    @DisplayName("묶어 보낸 멤버 UPDATE 중 한 행이라도 바뀌지 않으면 한 행씩 보낼 때와 같은 충돌 예외로 모두 되돌려진다")
    void batchedMemberUpdateStillDetectsMissedRow(Action action) {
        Scenario scenario = prepare(action, 5);
        Long missedApplicationId = scenario.applications().get(2).getId();
        jdbcTemplate.execute("CREATE FUNCTION skip_update() RETURNS trigger LANGUAGE plpgsql AS"
                + " $$ BEGIN RETURN NULL; END $$");
        jdbcTemplate.execute("CREATE TRIGGER skip_update BEFORE UPDATE ON interview_round_member FOR EACH ROW"
                + " WHEN (OLD.application_id = " + missedApplicationId + ") EXECUTE FUNCTION skip_update()");
        try {
            assertThatThrownBy(() -> run(scenario)).isInstanceOf(ObjectOptimisticLockingFailureException.class);
        } finally {
            jdbcTemplate.execute("DROP FUNCTION skip_update() CASCADE");
        }

        assertThat(notifiedUserIds()).isEmpty();
        assertThat(interviewRoundRepository.findById(scenario.roundId()).orElseThrow().getStatus())
                .isEqualTo(action.roundStatus);
        assertThat(interviewRoundMemberRepository.findByRoundIdAndStatus(scenario.roundId(), action.memberStatus))
                .hasSize(5);
    }
}
