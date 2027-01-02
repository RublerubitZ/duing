package com.duing.domain.interview.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.PendingItemsFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.exception.ApplicationDomainException;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.application.service.ApplicationService;
import com.duing.domain.application.service.dto.command.BulkUpdateApplicationStatusCommand;
import com.duing.domain.application.service.dto.command.UpdateApplicationStatusCommand;
import com.duing.domain.application.service.dto.query.BulkUpdateApplicationStatusResult;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.ClubClosureService;
import com.duing.domain.club.service.dto.command.CloseClubCommand;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.interview.service.dto.command.CreateInterviewRoundCommand;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.exception.RecruitmentException;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.service.UserService;
import jakarta.persistence.EntityManagerFactory;
import java.time.Clock;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.Map;
import java.util.TreeMap;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.PessimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 면접 라운드 만들기는 여러 지원서를 한꺼번에 쓴다 — 남는 행과, 같은 지원서를 만지는 다른 처리와 겹쳤을 때의 결과를 실제 스레드로 본다.
 * 늦은 쪽이 잠금 대기에 들어간 것을 본 뒤에야 앞선 쪽을 커밋한다 — 겹침을 우연에 맡기지 않는다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class InterviewRoundBulkCreateTest extends IntegrationTestBase {

    private static final String CONCURRENT_UPDATE = "다른 운영진이 먼저 상태를 변경했습니다. 새로고침 후 다시 시도해주세요.";
    private static final Throwable NONE = new Throwable("실패하지 않음");

    @Autowired InterviewRoundService interviewRoundService;
    @Autowired ApplicationService applicationService;
    @Autowired ApplicationRepository applicationRepository;
    @Autowired RecruitmentRepository recruitmentRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired ClubClosureService clubClosureService;
    @Autowired UserRepository userRepository;
    @Autowired UserService userService;
    @Autowired EntityManagerFactory entityManagerFactory;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired Clock clock;

    private final ExecutorService pool = Executors.newFixedThreadPool(5);
    private User leader;
    private User officer;
    private Club club;
    private Recruitment recruitment;

    @BeforeEach
    void setUp() {
        leader = userRepository.save(UserFixture.unique());
        officer = userRepository.save(UserFixture.unique());
        club = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
        recruitment = saveRecruitment();
    }

    @AfterEach
    void shutDownPool() {
        pool.shutdownNow();
    }

    @Test
    @DisplayName("지원자를 골라 라운드를 만들 때 나가는 SQL 문장 수는 3명이든 30명이든 같다")
    void statementCountDoesNotGrowWithApplicants() {
        assertThat(countStatementsOfCreate(30)).isEqualTo(countStatementsOfCreate(3));
    }

    @Test
    @DisplayName("라운드를 만들면 고른 순서대로 초대된 멤버가 남고, 새로 면접 대상이 된 지원자에게만 상태·이력이 남으며, 대기열 지원자까지 모두 version 이 오른다")
    void createLeavesExpectedRows() {
        Application submitted = saveApplication(ApplicationStatus.SUBMITTED);
        Application onHold = saveApplication(ApplicationStatus.ON_HOLD);
        Application queued = saveApplication(ApplicationStatus.INTERVIEW_PENDING);
        Application notSelected = saveApplication(ApplicationStatus.SUBMITTED);
        jdbcTemplate.update("UPDATE application SET updated_at = '2020-01-01'");
        Map<String, Long> before = rowCountByTable();

        Long roundId = create(leader, List.of(queued, submitted, onHold));

        Map<String, Long> added = rowCountByTable();
        added.replaceAll((table, count) -> count - before.get(table));
        added.values().removeIf(count -> count == 0);
        assertThat(added).as("알림·감사 등 다른 테이블에는 아무것도 남지 않는다").isEqualTo(Map.of(
                "interview_round", 1L, "interview_round_member", 3L, "application_status_history", 2L));
        assertThat(jdbcTemplate.queryForList("""
                SELECT concat_ws(' ', application_id, status, alternative_availability_text IS NULL, deleted_at IS NULL,
                                 updated_at = created_at, abs(extract(epoch FROM now() - created_at)) < 60)
                  FROM interview_round_member WHERE round_id = ? ORDER BY id
                """, String.class, roundId)).containsExactly(
                queued.getId() + " INVITED t t t t", submitted.getId() + " INVITED t t t t", onHold.getId() + " INVITED t t t t");
        assertThat(rowOf(submitted)).isEqualTo("INTERVIEW_PENDING t t SUBMITTED INTERVIEW_PENDING " + leader.getId() + " t");
        assertThat(rowOf(onHold)).isEqualTo("INTERVIEW_PENDING t t ON_HOLD INTERVIEW_PENDING " + leader.getId() + " t");
        assertThat(rowOf(queued)).as("상태가 그대로면 수정 시각도 그대로다").isEqualTo("INTERVIEW_PENDING t f");
        assertThat(rowOf(notSelected)).isEqualTo("SUBMITTED f f");
    }

    @Test
    @DisplayName("라운드를 만드는 중에 다른 운영진이 그 지원자들을 한 명씩 불합격시키면, 대기열에서 온 지원자까지 모두 먼저 변경됐다는 사유로 실패하고 라운드가 남는다")
    void singleChangeLosesToRoundInProgress() throws Exception {
        for (ApplicationStatus statusBefore : List.of(ApplicationStatus.SUBMITTED, ApplicationStatus.INTERVIEW_PENDING)) {
            recruitment = saveRecruitment();
            Application application = saveApplication(statusBefore);

            Throwable failure = whileCreating(List.of(application), () -> failureOf(() -> changeStatus(application, ApplicationStatus.REJECTED)));

            assertThat(failure).as("라운드 전 상태 %s", statusBefore)
                    .isInstanceOf(ApplicationDomainException.ConcurrentStatusUpdateException.class);
            assertInvited(application);
        }
    }

    @Test
    @DisplayName("라운드를 만드는 중에 그 지원자들을 일괄 불합격시키면 전 건이 먼저 변경됐다는 사유로 실패하고 라운드가 남는다")
    void bulkRejectLosesToRoundInProgress() throws Exception {
        List<Application> applications = List.of(saveApplication(ApplicationStatus.INTERVIEW_PENDING),
                saveApplication(ApplicationStatus.SUBMITTED), saveApplication(ApplicationStatus.ON_HOLD));

        BulkUpdateApplicationStatusResult result = whileCreating(applications, () -> bulkReject(applications));

        assertThat(result.updated()).isZero();
        assertThat(result.failures()).hasSize(3).extracting(BulkUpdateApplicationStatusResult.Failure::reason)
                .containsOnly(CONCURRENT_UPDATE);
        assertInvited(applications.toArray(Application[]::new));
    }

    @Test
    @DisplayName("라운드를 만드는 중에 지원자가 지원을 취소해도 취소는 반영되지 않고 지원자는 라운드에 남는다")
    void applicantCancelDoesNotRemoveInvitedApplicant() throws Exception {
        Application application = saveApplication(ApplicationStatus.SUBMITTED);

        Throwable failure = whileCreating(List.of(application), () -> failureOf(() ->
                applicationService.withdraw(application.getId(), application.getUser().getId())));

        // 원래 있던 결함 — 반영되지 않은 취소는 409 여야 하는데 성공으로 끝난다(@SQLDelete 가 0건을 지운 것을 아무도 확인하지 않는다). 고치면 이 줄을 바꾼다.
        assertThat(failure).isSameAs(NONE);
        assertInvited(application);
    }

    @Test
    @DisplayName("라운드를 만드는 중에 총동연이 동아리를 폐쇄하면 라운드가 끝나기를 기다렸다가 지원자를 모두 불합격시키고 라운드도 지운다")
    void clubClosureWaitsForRoundInProgress() throws Exception {
        User admin = userRepository.save(UserFixture.admin());
        List<Application> applications = List.of(
                saveApplication(ApplicationStatus.SUBMITTED), saveApplication(ApplicationStatus.INTERVIEW_PENDING));

        Throwable failure = whileCreating(applications, () -> failureOf(() -> closeClub(admin)));

        assertThat(failure).isSameAs(NONE);
        assertThat(applications).extracting(this::statusOf).containsOnly("REJECTED");
        assertThat(count("interview_round WHERE deleted_at IS NULL")).isZero();
    }

    @Test
    @DisplayName("다른 처리가 지원서 한 건을 바꾸는 중이면 라운드 만들기는 기다리지 않고 바로 거절되고 아무것도 남기지 않는다")
    void roundCreationFailsFastWhenAnApplicationIsBeingChanged() throws Exception {
        List<Application> applications = List.of(saveApplication(ApplicationStatus.SUBMITTED),
                saveApplication(ApplicationStatus.SUBMITTED), saveApplication(ApplicationStatus.INTERVIEW_PENDING));
        Application contested = applications.get(1);
        List<Runnable> earlierChanges = List.of(
                () -> changeStatus(contested, ApplicationStatus.ON_HOLD),
                () -> applicationService.withdraw(contested.getId(), contested.getUser().getId()),
                // 읽기 잠금과도 부딪혀야 한다 — 라운드 쪽 잠금을 FOR SHARE 로 약하게 바꾸면 여기서 걸린다.
                () -> jdbcTemplate.queryForList("SELECT id FROM application WHERE id = ? FOR SHARE", contested.getId()));

        for (Runnable earlierChange : earlierChanges) {
            Throwable failure = transactionTemplate.execute(txStatus -> {
                earlierChange.run();
                applicationRepository.flush();
                // 기다리면 이 트랜잭션이 끝나지 않아 get 이 시간 초과로 실패한다.
                Throwable creationFailure = get(pool.submit(() -> failureOf(() -> create(leader, applications))));
                txStatus.setRollbackOnly();
                return creationFailure;
            });

            assertThat(failure).isInstanceOf(PessimisticLockingFailureException.class);
            assertThat(count("interview_round")).isZero();
            assertThat(count("application_status_history")).isZero();
            assertThat(applications).extracting(this::statusOf).containsExactly("SUBMITTED", "SUBMITTED", "INTERVIEW_PENDING");
        }
    }

    @Test
    @DisplayName("라운드 만들기가 모집 잠금을 기다리는 사이 다른 운영진이 지원자를 보류로 바꾸면, 이력은 보류 다음에 면접 대상 순으로 남는다")
    void historyKeepsOrderWhenCreationWaited() {
        Application application = saveApplication(ApplicationStatus.SUBMITTED);

        Future<Long> creation = transactionTemplate.execute(txStatus -> {
            recruitmentRepository.findByIdForUpdate(recruitment.getId());
            Future<Long> waitingCreation = pool.submit(() -> create(leader, List.of(application)));
            awaitBlocked();
            get(pool.submit(() -> changeStatus(application, ApplicationStatus.ON_HOLD)));
            // 보류 이력은 JVM 시각이다 — 컨테이너 시계와의 차이로 흔들리지 않게 같은 순간의 DB 시각으로 맞춘다.
            jdbcTemplate.update("UPDATE application_status_history SET created_at = clock_timestamp()");
            return waitingCreation;
        });
        get(creation);

        assertThat(jdbcTemplate.queryForList(
                "SELECT new_status FROM application_status_history WHERE application_id = ? ORDER BY created_at",
                String.class, application.getId())).containsExactly("ON_HOLD", "INTERVIEW_PENDING");
    }

    @Test
    @DisplayName("동아리를 폐쇄하는 중에 라운드를 만들면 폐쇄가 끝나기를 기다렸다가 없는 모집으로 거절된다")
    void roundCreationLosesToClubClosure() throws Exception {
        User admin = userRepository.save(UserFixture.admin());
        List<Application> applications = List.of(saveApplication(ApplicationStatus.SUBMITTED));
        CountDownLatch closed = new CountDownLatch(1);
        Future<?> closing = pool.submit(() -> transactionTemplate.executeWithoutResult(txStatus -> {
            closeClub(admin);
            clubRepository.flush();
            closed.countDown();
            awaitBlocked();
        }));
        await(closed);

        Throwable failure = failureOf(() -> create(leader, applications));

        get(closing);
        assertThat(failure).isInstanceOf(RecruitmentException.RecruitmentNotFoundException.class);
        assertThat(count("interview_round")).isZero();
    }

    @Test
    @DisplayName("라운드 만들기 둘, 일괄 불합격, 한 명씩 불합격, 지원 취소, 탈퇴가 같은 지원자들에 한꺼번에 몰려도 교착이 없고, 결과가 난 지원자가 라운드에 남지 않는다")
    void everythingAtOnceNeverDeadlocksOrStrandsDecidedApplicants() throws Exception {
        for (int attempt = 0; attempt < 20; attempt++) {
            recruitment = saveRecruitment();
            List<Application> applications = IntStream.range(0, 12).mapToObj(index -> saveApplication(
                    index % 3 == 0 ? ApplicationStatus.INTERVIEW_PENDING : ApplicationStatus.SUBMITTED)).toList();
            List<Application> reversed = new ArrayList<>(applications);
            Collections.reverse(reversed);
            Application cancelling = applications.get(4);
            Application withdrawing = applications.get(7);

            List<List<Throwable>> failures = runTogether(List.of(
                    () -> List.of(failureOf(() -> create(leader, applications.subList(0, 8)))),
                    () -> List.of(failureOf(() -> create(officer, reversed.subList(0, 8)))),
                    () -> List.of(failureOf(() -> bulkReject(reversed.subList(2, 10)))),
                    () -> applications.stream().map(application -> failureOf(() ->
                            changeStatus(application, ApplicationStatus.REJECTED))).toList(),
                    () -> List.of(
                            failureOf(() -> applicationService.withdraw(cancelling.getId(), cancelling.getUser().getId())),
                            failureOf(() -> userService.withdraw(withdrawing.getUser().getId())))));

            assertThat(failures.stream().flatMap(List::stream).filter(failure -> failure != NONE)).allSatisfy(failure ->
                    assertThat(rootMessage(failure)).doesNotContain("deadlock"));
            assertThat(jdbcTemplate.queryForList("""
                    SELECT concat_ws(' ', a.id, a.status, a.deleted_at, m.status)
                      FROM interview_round_member m JOIN application a ON a.id = m.application_id
                     WHERE m.status <> 'EXCLUDED' AND (a.status <> 'INTERVIEW_PENDING' OR a.deleted_at IS NOT NULL)
                    """, String.class)).isEmpty();
            assertThat(count("""
                    (SELECT application_id FROM interview_round_member WHERE status <> 'EXCLUDED'
                      GROUP BY application_id HAVING count(*) > 1) AS placed_twice""")).isZero();
        }
    }

    private long countStatementsOfCreate(int applicantCount) {
        recruitment = saveRecruitment();
        List<Application> applications = IntStream.range(0, applicantCount).mapToObj(index -> saveApplication(
                index % 3 == 0 ? ApplicationStatus.INTERVIEW_PENDING : ApplicationStatus.SUBMITTED)).toList();
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        long statementsBefore = statistics.getPrepareStatementCount();

        create(leader, applications);

        return statistics.getPrepareStatementCount() - statementsBefore;
    }

    /** 라운드를 커밋 직전에 붙잡아 두고 다른 처리를 시작한다. 그 처리가 잠금 대기에 들어가면 라운드를 커밋한다. */
    private <T> T whileCreating(List<Application> applications, Callable<T> laterChange) throws Exception {
        CountDownLatch created = new CountDownLatch(1);
        Future<?> creation = pool.submit(() -> transactionTemplate.executeWithoutResult(txStatus -> {
            create(leader, applications);
            applicationRepository.flush();
            created.countDown();
            awaitBlocked();
        }));
        await(created);
        T outcome = get(pool.submit(laterChange));
        get(creation);
        return outcome;
    }

    private <T> List<T> runTogether(List<Callable<T>> tasks) {
        CountDownLatch start = new CountDownLatch(1);
        List<Future<T>> futures = tasks.stream().map(task -> pool.submit(() -> {
            await(start);
            return task.call();
        })).toList();
        start.countDown();
        return futures.stream().map(InterviewRoundBulkCreateTest::get).toList();
    }

    private Long create(User actor, List<Application> applications) {
        return interviewRoundService.createRound(new CreateInterviewRoundCommand(recruitment.getId(), actor.getId(),
                "1차 면접", null, null, applications.stream().map(Application::getId).toList()));
    }

    private void changeStatus(Application application, ApplicationStatus status) {
        applicationService.updateStatus(new UpdateApplicationStatusCommand(application.getId(), officer.getId(), status));
    }

    private BulkUpdateApplicationStatusResult bulkReject(List<Application> applications) {
        return applicationService.bulkUpdateStatus(new BulkUpdateApplicationStatusCommand(
                applications.stream().map(Application::getId).toList(), officer.getId(), ApplicationStatus.REJECTED));
    }

    /** 폐쇄는 운영 중단된 동아리만 된다 — 중단까지 같은 트랜잭션에 두어, 라운드 쪽 인가가 아직 운영 중인 동아리를 보게 한다. */
    private void closeClub(User admin) {
        transactionTemplate.executeWithoutResult(txStatus -> {
            jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());
            clubClosureService.close(new CloseClubCommand(club.getId(), admin.getId(), "활동 종료"));
        });
    }

    private void assertInvited(Application... applications) {
        for (Application application : applications) {
            assertThat(jdbcTemplate.queryForList("""
                    SELECT concat_ws(' ', a.status, a.deleted_at, m.status)
                      FROM application a LEFT JOIN interview_round_member m ON m.application_id = a.id WHERE a.id = ?
                    """, String.class, application.getId())).containsExactly("INTERVIEW_PENDING INVITED");
        }
    }

    private Recruitment saveRecruitment() {
        // 동아리마다 진행 중 모집은 하나뿐이다 — 앞 모집이 있으면 새 동아리에서 연다.
        if (recruitment != null) {
            club = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
            clubMemberRepository.save(ClubMember.asLeader(club, leader));
            clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
        }
        return PendingItemsFixture.saveRecruitment(recruitmentRepository, club, LocalDate.now(clock), false);
    }

    private Application saveApplication(ApplicationStatus status) {
        return PendingItemsFixture.saveApplication(
                applicationRepository, recruitment, userRepository.save(UserFixture.unique()), status);
    }

    /** 상태, version 이 올랐는지, 수정 시각이 바뀌었는지, 이력(이전 상태·새 상태·바꾼 사람·방금인지). */
    private String rowOf(Application application) {
        return jdbcTemplate.queryForObject("""
                SELECT concat_ws(' ', a.status, a.version > ?, a.updated_at > '2020-01-02',
                       (SELECT string_agg(concat_ws(' ', h.previous_status, h.new_status, h.changed_by,
                                                    abs(extract(epoch FROM LOCALTIMESTAMP - h.created_at)) < 60), ',')
                          FROM application_status_history h WHERE h.application_id = a.id))
                  FROM application a WHERE a.id = ?
                """, String.class, application.getVersion(), application.getId());
    }

    private String statusOf(Application application) {
        return jdbcTemplate.queryForObject("SELECT status FROM application WHERE id = ?", String.class, application.getId());
    }

    private long count(String fromClause) {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM " + fromClause, Long.class);
    }

    private Map<String, Long> rowCountByTable() {
        Map<String, Long> rowCountByTable = new TreeMap<>();
        jdbcTemplate.queryForList("SELECT tablename FROM pg_tables WHERE schemaname = 'public'", String.class)
                .forEach(table -> rowCountByTable.put(table, count("\"" + table + "\"")));
        return rowCountByTable;
    }

    private static Throwable failureOf(Runnable action) {
        try {
            action.run();
            return NONE;
        } catch (Throwable failure) {
            return failure;
        }
    }

    private static String rootMessage(Throwable failure) {
        Throwable cause = failure;
        while (cause.getCause() != null) {
            cause = cause.getCause();
        }
        return String.valueOf(cause.getMessage());
    }

    private static <T> T get(Future<T> future) {
        try {
            return future.get(20, TimeUnit.SECONDS);
        } catch (Exception failure) {
            throw new IllegalStateException(failure);
        }
    }

    private static void await(CountDownLatch latch) {
        try {
            if (!latch.await(10, TimeUnit.SECONDS)) {
                throw new IllegalStateException("앞 단계가 제한 시간 안에 끝나지 않았다.");
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }

    private void awaitBlocked() {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            if (count("pg_locks WHERE NOT granted") > 0) {
                return;
            }
            try {
                Thread.sleep(20);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(interrupted);
            }
        }
        throw new IllegalStateException("제한 시간 안에 잠금 대기에 들어간 처리가 없었다.");
    }
}
