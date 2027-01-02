package com.duing.domain.application.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.InterviewAvailabilityFixture;
import com.duing.common.fixture.InterviewRoundFixture;
import com.duing.common.fixture.InterviewSlotFixture;
import com.duing.common.fixture.PendingItemsFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.exception.ApplicationDomainException;
import com.duing.domain.application.repository.ApplicationRepository;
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
import com.duing.domain.interview.entity.InterviewRound;
import com.duing.domain.interview.entity.InterviewRoundMember;
import com.duing.domain.interview.entity.InterviewSlot;
import com.duing.domain.interview.entity.RoundStatus;
import com.duing.domain.interview.repository.InterviewAvailabilityRepository;
import com.duing.domain.interview.repository.InterviewRoundMemberRepository;
import com.duing.domain.interview.repository.InterviewRoundRepository;
import com.duing.domain.interview.repository.InterviewSlotRepository;
import com.duing.domain.interview.service.InterviewAssignmentService;
import com.duing.domain.recruitment.entity.ApplicationMode;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.service.UserService;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.ConcurrencyFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 일괄 불합격은 여러 지원자를 한 트랜잭션에 묶으므로, 다른 처리와 겹쳐도 겹친 건만 실패하고 나머지는 저장되는지를 실제 스레드로 본다.
 * 앞선 처리는 일괄이 잠금 대기에 들어간 것을 본 뒤에야 커밋한다 — 겹침을 우연에 맡기지 않는다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ApplicationBulkStatusConcurrencyTest extends IntegrationTestBase {

    private static final String CONCURRENT_UPDATE = "다른 운영진이 먼저 상태를 변경했습니다. 새로고침 후 다시 시도해주세요.";
    private static final String GENERIC_FAILURE = "해당 지원서를 처리할 권한이 없거나 존재하지 않습니다.";
    private static final String SYSTEM_FAILURE = "일시적 오류로 처리하지 못했습니다.";

    @Autowired ApplicationService applicationService;
    @Autowired ApplicationRepository applicationRepository;
    @Autowired RecruitmentRepository recruitmentRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired UserRepository userRepository;
    @Autowired UserService userService;
    @Autowired ClubClosureService clubClosureService;
    @Autowired InterviewAssignmentService interviewAssignmentService;
    @Autowired InterviewRoundRepository interviewRoundRepository;
    @Autowired InterviewRoundMemberRepository interviewRoundMemberRepository;
    @Autowired InterviewSlotRepository interviewSlotRepository;
    @Autowired InterviewAvailabilityRepository interviewAvailabilityRepository;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired Clock clock;

    private final ExecutorService pool = Executors.newFixedThreadPool(5);
    private User leader;
    private User officer;
    private Club club;

    @BeforeEach
    void setUp() {
        leader = userRepository.save(UserFixture.unique());
        officer = userRepository.save(UserFixture.unique());
        club = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
    }

    @AfterEach
    void shutDownPool() {
        pool.shutdownNow();
    }

    @Test
    @DisplayName("다른 운영진이 한 명을 먼저 보류하는 중에 일괄 불합격을 누르면, 그 한 명만 먼저 변경됐다는 사유로 실패하고 나머지는 불합격한다")
    void onlyTheApplicantChangedFirstFails() throws Exception {
        List<Application> applications = saveApplications(saveRecruitment(), 3);
        Application contested = applications.get(1);

        BulkUpdateApplicationStatusResult result = bulkRejectWhile(applications, () ->
                applicationService.updateStatus(new UpdateApplicationStatusCommand(
                        contested.getId(), officer.getId(), ApplicationStatus.ON_HOLD)));

        // 보류 → 불합격은 그 자체로는 되는 전이다. 그래도 운영진이 보지 못한 변경 위에 덮어쓰지 않는다.
        assertOnlyOneFailed(result, contested, CONCURRENT_UPDATE);
        assertThat(statusOf(contested)).isEqualTo("ON_HOLD");
        assertRejected(applications.get(0), applications.get(2));
    }

    @Test
    @DisplayName("일괄 불합격이 잠금을 기다리는 동안 다른 운영진의 변경이 저장되면, 최신순 이력에서 불합격이 그 변경보다 위에 온다")
    void historyTimeIsWhenWrittenNotWhenBulkStarted() throws Exception {
        List<Application> applications = saveApplications(saveRecruitment(), 3);
        Application contested = applications.get(1);
        CountDownLatch locked = new CountDownLatch(1);
        Future<?> earlier = pool.submit(() -> transactionTemplate.executeWithoutResult(txStatus -> {
            userRepository.findByIdForUpdate(contested.getUser().getId());
            locked.countDown();
            awaitBlocked(1); // 일괄이 시작된 뒤에 바꾼다.
            applicationService.updateStatus(new UpdateApplicationStatusCommand(
                    contested.getId(), officer.getId(), ApplicationStatus.ON_HOLD));
            // 엔티티 이력은 JVM 시각이다 — 컨테이너 시계와의 차이로 흔들리지 않게 같은 순간의 DB 시각으로 맞춘다.
            jdbcTemplate.update("UPDATE application_status_history SET created_at = clock_timestamp()");
        }));
        await(locked);

        assertOnlyOneFailed(bulk(leader, ApplicationStatus.REJECTED, applications), contested, CONCURRENT_UPDATE);

        earlier.get(10, TimeUnit.SECONDS);
        assertThat(jdbcTemplate.queryForList(
                "SELECT new_status FROM application_status_history ORDER BY created_at DESC", String.class))
                .containsExactly("REJECTED", "REJECTED", "ON_HOLD");
    }

    @Test
    @DisplayName("지원자가 탈퇴하는 중에 일괄 불합격을 누르면, 탈퇴한 지원자만 실패하고 나머지는 불합격한다")
    void onlyTheWithdrawingApplicantFails() throws Exception {
        List<Application> applications = saveApplications(saveRecruitment(), 3);
        Application withdrawing = applications.get(1);

        BulkUpdateApplicationStatusResult result = bulkRejectWhile(applications, () ->
                userService.withdraw(withdrawing.getUser().getId()));

        assertOnlyOneFailed(result, withdrawing, GENERIC_FAILURE);
        assertThat(statusOf(withdrawing)).isEqualTo("SUBMITTED");
        assertRejected(applications.get(0), applications.get(2));
    }

    @Test
    @DisplayName("지원을 취소하는 중에 일괄 불합격을 누르면, 취소한 지원자만 실패하고 나머지는 불합격한다")
    void onlyTheCancellingApplicantFails() throws Exception {
        List<Application> applications = saveApplications(saveRecruitment(), 3);
        Application cancelling = applications.get(1);

        BulkUpdateApplicationStatusResult result = bulkRejectWhile(applications, () -> {
            applicationService.withdraw(cancelling.getId(), cancelling.getUser().getId());
            applicationRepository.flush();
        });

        assertOnlyOneFailed(result, cancelling, GENERIC_FAILURE);
        assertThat(statusOf(cancelling)).isEqualTo("SUBMITTED");
        assertRejected(applications.get(0), applications.get(2));
    }

    @Test
    @DisplayName("총동연이 동아리를 폐쇄하는 중에 일괄 불합격을 눌러도, 폐쇄가 남긴 불합격 이력 한 건씩만 남고 일괄 쪽은 모두 실패한다")
    void clubClosureWinsOverBulk() throws Exception {
        User admin = userRepository.save(UserFixture.admin());
        List<Application> applications = saveApplications(saveRecruitment(), 3);

        // 폐쇄는 운영 중단된 동아리만 된다 — 중단까지 커밋 전에 두어, 일괄 처리의 인가가 아직 운영 중인 동아리를 보게 한다.
        BulkUpdateApplicationStatusResult result = bulkRejectWhile(applications, () -> {
            jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());
            clubClosureService.close(new CloseClubCommand(club.getId(), admin.getId(), "활동 종료"));
        });

        assertThat(result.updated()).isZero();
        assertThat(result.failures()).extracting(BulkUpdateApplicationStatusResult.Failure::reason)
                .containsOnly(CONCURRENT_UPDATE);
        assertThat(jdbcTemplate.queryForList("SELECT changed_by FROM application_status_history", Long.class))
                .containsExactly(admin.getId(), admin.getId(), admin.getId());
    }

    @Test
    @DisplayName("면접 자동 배정이 도는 중에 배정 대상들을 일괄 불합격시켜도 교착 없이 모두 불합격하고, 방금 만들어진 초안 배정도 지워진다")
    void applicantsBeingAssignedAreReleasedFromRound() throws Exception {
        Recruitment recruitment = PendingItemsFixture.saveRecruitment(
                recruitmentRepository, club, LocalDate.now(clock), false);
        List<Application> applications = saveApplications(recruitment, 3);
        jdbcTemplate.update("UPDATE application SET status = 'INTERVIEW_PENDING'");
        LocalDateTime now = LocalDateTime.now(clock);
        InterviewRound round = interviewRoundRepository.save(InterviewRoundFixture.withStatus(
                recruitment.getId(), now.plusDays(1), null, RoundStatus.ASSIGNING));
        InterviewSlot slot = interviewSlotRepository.save(
                InterviewSlotFixture.create(round.getId(), now.plusDays(2), applications.size()));
        for (Application application : applications) {
            InterviewRoundMember member = InterviewRoundMember.invite(round.getId(), application.getId());
            member.markResponded();
            interviewRoundMemberRepository.save(member);
            interviewAvailabilityRepository.save(
                    InterviewAvailabilityFixture.link(application.getId(), slot.getId(), round.getId()));
        }

        BulkUpdateApplicationStatusResult result = bulkRejectWhile(applications, () ->
                assertThat(interviewAssignmentService.autoAssign(round.getId(), officer.getId()).assignedMemberCount()).isEqualTo(3));

        assertThat(result).isEqualTo(new BulkUpdateApplicationStatusResult(3, List.of()));
        assertThat(jdbcTemplate.queryForList("SELECT DISTINCT status FROM interview_round_member", String.class))
                .containsExactly("EXCLUDED");
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM interview_schedule WHERE deleted_at IS NULL", Integer.class))
                .isZero();
    }

    @Test
    @DisplayName("일괄 불합격이 먼저 잡은 지원자를 다른 운영진이 한 명씩 보류하려 하면 단건이 먼저 변경됐다는 사유로 실패한다")
    void singleChangeLosesToBulkInProgress() throws Exception {
        List<Application> applications = saveApplications(saveRecruitment(), 3);
        CountDownLatch lastApplicantLocked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        // 마지막 지원자의 계정 행을 붙잡아, 앞의 둘을 잠근 일괄이 그 자리에서 기다리게 한다.
        Future<?> holder = pool.submit(() -> transactionTemplate.executeWithoutResult(txStatus -> {
            userRepository.findByIdForUpdate(applications.get(2).getUser().getId());
            lastApplicantLocked.countDown();
            await(release);
        }));
        await(lastApplicantLocked);
        Future<BulkUpdateApplicationStatusResult> bulk =
                pool.submit(() -> bulk(leader, ApplicationStatus.REJECTED, applications));
        awaitBlocked(1);
        Future<Throwable> single = pool.submit(() -> failureOf(() -> applicationService.updateStatus(
                new UpdateApplicationStatusCommand(
                        applications.get(0).getId(), officer.getId(), ApplicationStatus.ON_HOLD))));
        awaitBlocked(2);
        release.countDown();

        holder.get(10, TimeUnit.SECONDS);
        assertThat(bulk.get(10, TimeUnit.SECONDS)).isEqualTo(new BulkUpdateApplicationStatusResult(3, List.of()));
        assertThat(single.get(10, TimeUnit.SECONDS))
                .isInstanceOf(ApplicationDomainException.ConcurrentStatusUpdateException.class);
        assertRejected(applications.toArray(Application[]::new));
    }

    @Test
    @DisplayName("두 운영진이 같은 지원자들을 서로 반대 순서로 합격·불합격시켜도 교착 없이 끝나고, 지원자마다 한쪽만 성공해 이력 한 건과 맞는 부원 등록이 남는다")
    void oppositeBulkChangesNeverDeadlockOrOverwrite() throws Exception {
        Recruitment recruitment = saveRecruitment();
        for (int round = 0; round < 15; round++) {
            List<Application> applications = saveApplications(recruitment, 12);
            List<Application> reversed = new ArrayList<>(applications);
            Collections.reverse(reversed);

            List<BulkUpdateApplicationStatusResult> results = runTogether(List.of(
                    () -> bulk(leader, ApplicationStatus.ACCEPTED, applications),
                    () -> bulk(officer, ApplicationStatus.REJECTED, reversed)));

            assertThat(results.stream().mapToInt(BulkUpdateApplicationStatusResult::updated).sum())
                    .as("지원자마다 정확히 한 번만 바뀐다").isEqualTo(applications.size());
            // 건별로 처리하는 합격 쪽은 경합에 지면 "일시적 오류" 가 섞인다(묶기 전과 같다) — 묶음 쪽만 본다.
            assertThat(results.get(1).failures()).extracting(BulkUpdateApplicationStatusResult.Failure::reason)
                    .doesNotContain(SYSTEM_FAILURE);
            for (Application application : applications) {
                assertThat(jdbcTemplate.queryForList(
                        "SELECT new_status FROM application_status_history WHERE application_id = ?",
                        String.class, application.getId())).containsExactly(statusOf(application));
                assertThat(isMember(application)).isEqualTo("ACCEPTED".equals(statusOf(application)));
            }
        }
    }

    @Test
    @DisplayName("일괄 불합격 둘, 한 명씩 합격, 운영 중단 정리가 같은 지원자들에 한꺼번에 몰려도 교착이 나지 않는다")
    void bulkSingleAndAdminCleanupNeverDeadlock() throws Exception {
        User admin = userRepository.save(UserFixture.admin());
        Recruitment recruitment = saveRecruitment();
        for (int round = 0; round < 15; round++) {
            List<Application> applications = saveApplications(recruitment, 12);
            List<Application> reversed = new ArrayList<>(applications);
            Collections.reverse(reversed);

            List<Object> outcomes = runTogether(List.of(
                    () -> bulk(leader, ApplicationStatus.REJECTED, applications),
                    () -> bulk(officer, ApplicationStatus.REJECTED, reversed),
                    () -> reversed.stream().map(application -> failureOf(() -> applicationService.updateStatus(
                            new UpdateApplicationStatusCommand(
                                    application.getId(), officer.getId(), ApplicationStatus.ACCEPTED)))).toList(),
                    () -> Stream.of(failureOf(() -> applicationService.rejectActiveOnClubDeactivation(
                            club.getId(), admin.getId()))).toList()));

            for (Object outcome : outcomes) {
                if (outcome instanceof BulkUpdateApplicationStatusResult result) {
                    assertThat(result.failures()).extracting(BulkUpdateApplicationStatusResult.Failure::reason)
                            .doesNotContain(SYSTEM_FAILURE);
                } else {
                    // 버전이 어긋난 쪽이 지는 것은 지금과 같다 — 데이터베이스가 교착으로 끊은 것만 잡는다.
                    assertThat((List<?>) outcome).allSatisfy(failure -> assertThat(
                            failure instanceof ConcurrencyFailureException
                                    && !(failure instanceof ObjectOptimisticLockingFailureException))
                            .as("교착: %s", failure).isFalse());
                }
            }
        }
    }

    @Test
    @DisplayName("운영 중단 정리가 지원서를 절반쯤 바꾼 때 일괄 불합격을 눌러도 교착 없이 정리가 끝나고, 일괄 쪽은 모두 먼저 변경됐다는 사유로 실패한다")
    void adminCleanupLocksInTheSameOrderAsBulk() throws Exception {
        User admin = userRepository.save(UserFixture.admin());
        List<Application> applications = saveApplications(saveRecruitment(), 3);
        // 행이 놓인 순서를 번호의 반대로 만든다 — 정렬 없는 조회는 놓인 순서대로 돌려준다.
        for (String status : List.of("ON_HOLD", "SUBMITTED")) {
            for (int index = applications.size() - 1; index >= 0; index--) {
                jdbcTemplate.update("UPDATE application SET status = ? WHERE id = ?", status, applications.get(index).getId());
            }
        }
        CountDownLatch middleLocked = new CountDownLatch(1);
        CountDownLatch release = new CountDownLatch(1);
        // 가운데 지원서를 붙잡아, 정리가 한쪽 끝을 바꾼 채 기다리는 동안 일괄이 다른 쪽 끝부터 잠그게 한다.
        Future<?> holder = pool.submit(() -> transactionTemplate.executeWithoutResult(txStatus -> {
            jdbcTemplate.queryForList("SELECT id FROM application WHERE id = ? FOR NO KEY UPDATE", applications.get(1).getId());
            middleLocked.countDown();
            await(release);
        }));
        await(middleLocked);
        Future<Integer> cleanup = pool.submit(() -> applicationService.rejectActiveOnClubDeactivation(club.getId(), admin.getId()));
        awaitBlocked(1);
        Future<BulkUpdateApplicationStatusResult> bulk =
                pool.submit(() -> bulk(leader, ApplicationStatus.REJECTED, applications));
        awaitBlocked(2);
        release.countDown();

        holder.get(10, TimeUnit.SECONDS);
        assertThat(cleanup.get(10, TimeUnit.SECONDS)).isEqualTo(3);
        assertThat(bulk.get(10, TimeUnit.SECONDS).failures())
                .extracting(BulkUpdateApplicationStatusResult.Failure::reason)
                .containsExactly(CONCURRENT_UPDATE, CONCURRENT_UPDATE, CONCURRENT_UPDATE);
    }

    /**
     * 앞선 처리를 커밋 직전에 붙잡아 두고 일괄 처리를 시작한다. 일괄이 잠금 대기에 들어가면 앞선 처리를 커밋한다.
     */
    private BulkUpdateApplicationStatusResult bulkRejectWhile(List<Application> applications, Runnable earlierChange)
            throws Exception {
        CountDownLatch changed = new CountDownLatch(1);
        Future<?> earlier = pool.submit(() -> transactionTemplate.executeWithoutResult(txStatus -> {
            earlierChange.run();
            applicationRepository.flush();
            changed.countDown();
            awaitBlocked(1);
        }));
        Future<BulkUpdateApplicationStatusResult> bulk = pool.submit(() -> {
            await(changed);
            return bulk(leader, ApplicationStatus.REJECTED, applications);
        });
        earlier.get(20, TimeUnit.SECONDS);
        return bulk.get(20, TimeUnit.SECONDS);
    }

    private <T> List<T> runTogether(List<Callable<T>> tasks) throws Exception {
        CountDownLatch start = new CountDownLatch(1);
        List<Future<T>> futures = tasks.stream().map(task -> pool.submit(() -> {
            await(start);
            return task.call();
        })).toList();
        start.countDown();
        List<T> results = new ArrayList<>();
        for (Future<T> future : futures) {
            results.add(future.get(30, TimeUnit.SECONDS));
        }
        return results;
    }

    private BulkUpdateApplicationStatusResult bulk(User actor, ApplicationStatus status, List<Application> applications) {
        return applicationService.bulkUpdateStatus(new BulkUpdateApplicationStatusCommand(
                applications.stream().map(Application::getId).toList(), actor.getId(), status));
    }

    private static Throwable failureOf(Runnable action) {
        try {
            action.run();
            return null;
        } catch (Throwable failure) {
            return failure;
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

    private void awaitBlocked(int sessionCount) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            Integer blocked = jdbcTemplate.queryForObject(
                    "SELECT COUNT(DISTINCT pid) FROM pg_locks WHERE NOT granted", Integer.class);
            if (blocked != null && blocked >= sessionCount) {
                return;
            }
            try {
                Thread.sleep(20);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(interrupted);
            }
        }
        throw new IllegalStateException("제한 시간 안에 잠금 대기에 들어간 처리가 " + sessionCount + "개가 되지 않았다.");
    }

    private Recruitment saveRecruitment() {
        LocalDate today = LocalDate.now(clock);
        return recruitmentRepository.save(Recruitment.createWithOptions(club, "일괄경합모집", null,
                today.minusDays(1), today.plusDays(7), 10, ApplicationMode.SELF, null, false, TargetRole.MEMBER, null, null, false));
    }

    private List<Application> saveApplications(Recruitment recruitment, int count) {
        return IntStream.range(0, count).mapToObj(index -> applicationRepository.save(
                Application.submit(recruitment, userRepository.save(UserFixture.unique()), List.of()))).toList();
    }

    private void assertOnlyOneFailed(BulkUpdateApplicationStatusResult result, Application failed, String reason) {
        assertThat(result.updated()).isEqualTo(2);
        assertThat(result.failures())
                .extracting(BulkUpdateApplicationStatusResult.Failure::applicationId,
                        BulkUpdateApplicationStatusResult.Failure::reason)
                .containsExactly(tuple(failed.getId(), reason));
    }

    private void assertRejected(Application... applications) {
        for (Application application : applications) {
            assertThat(statusOf(application)).isEqualTo("REJECTED");
        }
    }

    private String statusOf(Application application) {
        return jdbcTemplate.queryForObject("SELECT status FROM application WHERE id = ?", String.class, application.getId());
    }

    private boolean isMember(Application application) {
        return clubMemberRepository.existsByClubIdAndUserId(club.getId(), application.getUser().getId());
    }
}
