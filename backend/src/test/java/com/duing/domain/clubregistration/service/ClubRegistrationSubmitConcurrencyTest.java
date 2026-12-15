package com.duing.domain.clubregistration.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.exception.ClubException;
import com.duing.domain.club.service.ClubService;
import com.duing.domain.club.service.dto.command.UpdateClubStatusCommand;
import com.duing.domain.clubregistration.exception.ClubRegistrationException;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 제출 × 총동연 상태 변경·같은 학생의 동시 제출(스펙 §4 경합 결과). 앞선 쪽이 트랜잭션을 붙잡은 채 커밋을 미루면 뒤쪽은
 * 동아리(또는 users) 행 잠금에서 기다렸다가 커밋된 결과를 다시 보고 분기한다 — 학생이 뒤면 409, 총동연이 뒤면 404.
 * 붙잡는 쪽은 상대가 끝나기를 최대 3초 기다린 뒤 커밋한다(상대는 잠금 대기라 그 전에 끝나지 못한다 — 선례
 * JoinRequestApproveWithdrawalConcurrencyTest).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubRegistrationSubmitConcurrencyTest extends IntegrationTestBase {

    private static final String REQUESTER_STUDENT_ID = "20261001";

    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubService clubService;
    @Autowired UserRepository userRepository;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired JdbcTemplate jdbcTemplate;

    private User requester;
    private User admin;

    @BeforeEach
    void setUp() {
        requester = userRepository.save(ClubRegistrationFixture.student(REQUESTER_STUDENT_ID));
        admin = userRepository.save(UserFixture.admin());
    }

    @Test
    @DisplayName("총동연 재심사가 동아리를 잠근 채 커밋하면 뒤이은 다시 신청은 승인 대기를 보고 409 로 끝난다")
    void adminReReviewFirstMakesResubmissionConflict() throws Exception {
        Long rejectedClubId = submitAndReject("공대밴드");
        CountDownLatch adminLocked = new CountDownLatch(1);
        CountDownLatch studentDone = new CountDownLatch(1);

        List<Throwable> failures = runConcurrently(
                () -> holdInTransaction(() -> clubService.updateStatus(new UpdateClubStatusCommand(
                        rejectedClubId, ClubStatus.PENDING_APPROVAL, null, admin.getId())), adminLocked, studentDone),
                () -> {
                    adminLocked.await();
                    try {
                        return attempt(() -> clubRegistrationService.submit(
                                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId())));
                    } finally {
                        studentDone.countDown();
                    }
                });

        assertThat(failures).singleElement().isInstanceOf(ClubRegistrationException.OpenRegistrationExists.class);
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ?", String.class, rejectedClubId))
                .isEqualTo("PENDING_APPROVAL");
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("다시 신청이 반려 동아리를 잠근 채 취소·커밋하면 뒤이은 총동연 재심사는 동아리를 찾지 못해 404 로 끝난다")
    void resubmissionFirstMakesAdminReReviewNotFound() throws Exception {
        Long rejectedClubId = submitAndReject("공대밴드");
        CountDownLatch studentLocked = new CountDownLatch(1);
        CountDownLatch adminDone = new CountDownLatch(1);

        List<Throwable> failures = runConcurrently(
                () -> holdInTransaction(() -> clubRegistrationService.submit(
                        ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId())),
                        studentLocked, adminDone),
                () -> {
                    studentLocked.await();
                    try {
                        return attempt(() -> clubService.updateStatus(new UpdateClubStatusCommand(
                                rejectedClubId, ClubStatus.PENDING_APPROVAL, null, admin.getId())));
                    } finally {
                        adminDone.countDown();
                    }
                });

        assertThat(failures).singleElement().isInstanceOf(ClubException.ClubNotFoundException.class);
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM club WHERE id = ?",
                Boolean.class, rejectedClubId)).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club WHERE status = 'PENDING_APPROVAL' AND deleted_at IS NULL", Integer.class))
                .isEqualTo(1);
    }

    @Test
    @DisplayName("같은 학생이 제출을 두 번 연달아 눌러도 users 행 잠금으로 직렬화돼 동아리는 하나만 생기고 다른 하나는 409 다")
    void doubleSubmitCreatesOnlyOneClub() throws Exception {
        CountDownLatch bothReady = new CountDownLatch(2);

        List<Throwable> failures = runConcurrently(
                () -> {
                    bothReady.countDown();
                    bothReady.await();
                    return attempt(() -> clubRegistrationService.submit(
                            ClubRegistrationFixture.college("동시제출가", 7).toCommand(requester.getId())));
                },
                () -> {
                    bothReady.countDown();
                    bothReady.await();
                    return attempt(() -> clubRegistrationService.submit(
                            ClubRegistrationFixture.college("동시제출나", 7).toCommand(requester.getId())));
                });

        assertThat(failures).singleElement().isInstanceOf(ClubRegistrationException.OpenRegistrationExists.class);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_registration WHERE requester_user_id = ?", Integer.class, requester.getId()))
                .isEqualTo(1);
    }

    private Long submitAndReject(String clubName) {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college(clubName, 7).toCommand(requester.getId()));
        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.REJECTED, "회칙 보완 필요", admin.getId()));
        return clubId;
    }

    /** work 를 한 트랜잭션에서 실행하고, 잠금을 쥔 채 상대가 끝나기를 최대 3초 기다린 뒤 커밋한다. */
    private Throwable holdInTransaction(Runnable work, CountDownLatch locked, CountDownLatch otherDone) {
        try {
            transactionTemplate.executeWithoutResult(txStatus -> {
                work.run();
                locked.countDown();
                try {
                    otherDone.await(3, TimeUnit.SECONDS);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    throw new IllegalStateException("래치 대기가 중단되었다.", interrupted);
                }
            });
            return null;
        } catch (Throwable failure) {
            locked.countDown();
            return failure;
        }
    }

    private Throwable attempt(Runnable work) {
        try {
            work.run();
            return null;
        } catch (Throwable failure) {
            return failure;
        }
    }

    private List<Throwable> runConcurrently(Callable<Throwable> firstTask, Callable<Throwable> secondTask)
            throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        List<Future<Throwable>> outcomes = pool.invokeAll(List.of(firstTask, secondTask));
        pool.shutdown();
        assertThat(pool.awaitTermination(20, TimeUnit.SECONDS)).as("동시 처리 테스트가 시간 내에 완료").isTrue();
        return outcomes.stream().map(this::quietGet).filter(Objects::nonNull).toList();
    }

    private Throwable quietGet(Future<Throwable> future) {
        try {
            return future.get(15, TimeUnit.SECONDS);
        } catch (Exception executionFailure) {
            return executionFailure;
        }
    }
}
