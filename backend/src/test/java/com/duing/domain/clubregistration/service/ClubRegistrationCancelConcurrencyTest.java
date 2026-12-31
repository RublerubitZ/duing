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
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 학생 취소 × 총동연 승인(스펙 §4 경합 결과) — 같은 club 잠금에서 직렬화돼 학생이 뒤면 409, 총동연이 뒤면 404.
 * 같은 학생의 동시 취소는 한 번만 취소되고 뒤쪽은 404 다(users·club 잠금 둘 다에서 직렬화된다).
 * 같은 학생의 다시 신청 × 취소는 users 잠금에서 직렬화돼 취소가 다시 신청으로 생긴 새 신청을 취소한다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubRegistrationCancelConcurrencyTest extends IntegrationTestBase {

    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubService clubService;
    @Autowired UserRepository userRepository;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired JdbcTemplate jdbcTemplate;

    private User requester;
    private User admin;
    // holdInTransaction 이 잠금을 쥐고 있는 동안 상대가 끝났는지 — 상대가 잠금에서 기다렸다면 false 다.
    private final AtomicBoolean otherFinishedWhileHeld = new AtomicBoolean();

    @BeforeEach
    void setUp() {
        requester = userRepository.save(ClubRegistrationFixture.student("20261001"));
        admin = userRepository.save(UserFixture.admin());
    }

    @Test
    @DisplayName("총동연 승인이 동아리를 잠근 채 커밋하면 뒤이은 학생 취소는 승인을 보고 409 로 끝난다")
    void approvalFirstMakesCancellationConflict() throws Exception {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        CountDownLatch adminLocked = new CountDownLatch(1);
        CountDownLatch studentDone = new CountDownLatch(1);

        List<Throwable> failures = runConcurrently(
                () -> holdInTransaction(() -> clubService.updateStatus(
                        new UpdateClubStatusCommand(clubId, ClubStatus.ACTIVE, null, admin.getId())),
                        adminLocked, studentDone),
                () -> {
                    awaitLatch(adminLocked);
                    try {
                        return attempt(() -> clubRegistrationService.cancelMine(requester.getId()));
                    } finally {
                        studentDone.countDown();
                    }
                });

        assertThat(otherFinishedWhileHeld).as("학생 취소는 승인이 커밋될 때까지 끝나지 못한다").isFalse();
        assertThat(failures).singleElement().isInstanceOf(ClubRegistrationException.AlreadyApproved.class);
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ? AND deleted_at IS NULL",
                String.class, clubId)).isEqualTo("ACTIVE");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isTrue();
    }

    @Test
    @DisplayName("학생 취소가 동아리를 잠근 채 커밋하면 뒤이은 총동연 승인은 동아리를 찾지 못해 404 로 끝난다")
    void cancellationFirstMakesApprovalNotFound() throws Exception {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        CountDownLatch studentLocked = new CountDownLatch(1);
        CountDownLatch adminDone = new CountDownLatch(1);

        List<Throwable> failures = runConcurrently(
                () -> holdInTransaction(() -> clubRegistrationService.cancelMine(requester.getId()),
                        studentLocked, adminDone),
                () -> {
                    awaitLatch(studentLocked);
                    try {
                        return attempt(() -> clubService.updateStatus(
                                new UpdateClubStatusCommand(clubId, ClubStatus.ACTIVE, null, admin.getId())));
                    } finally {
                        adminDone.countDown();
                    }
                });

        assertThat(otherFinishedWhileHeld).as("총동연 승인은 취소가 커밋될 때까지 끝나지 못한다").isFalse();
        assertThat(failures).singleElement().isInstanceOf(ClubException.ClubNotFoundException.class);
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM club WHERE id = ?",
                Boolean.class, clubId)).isTrue();
    }

    @Test
    @DisplayName("같은 학생의 첫 취소가 커밋 전일 때 두 번째 취소는 잠금에서 기다렸다가 취소된 신청을 보고 404 로 끝난다")
    void doubleCancellationCancelsOnlyOnce() throws Exception {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        CountDownLatch firstCancelled = new CountDownLatch(1);
        CountDownLatch secondDone = new CountDownLatch(1);

        List<Throwable> failures = runConcurrently(
                () -> holdInTransaction(() -> clubRegistrationService.cancelMine(requester.getId()),
                        firstCancelled, secondDone),
                () -> {
                    awaitLatch(firstCancelled);
                    try {
                        return attempt(() -> clubRegistrationService.cancelMine(requester.getId()));
                    } finally {
                        secondDone.countDown();
                    }
                });

        assertThat(otherFinishedWhileHeld).as("두 번째 취소는 첫 취소가 커밋될 때까지 끝나지 못한다").isFalse();
        assertThat(failures).singleElement().isInstanceOf(ClubRegistrationException.NotFound.class);
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM club WHERE id = ?",
                Boolean.class, clubId)).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NOT NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_audit_event WHERE club_id = ? AND event_type = 'CLUB_CLOSED'",
                Integer.class, clubId)).isEqualTo(1);
    }

    @Test
    @DisplayName("반려 뒤 다시 신청이 커밋 전일 때 같은 학생의 취소는 users 행 잠금에서 기다렸다가 새 신청을 취소한다")
    void cancellationDuringResubmissionCancelsNewRegistration() throws Exception {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        Long rejectedClubId = clubRegistrationService.submit(builder.toCommand(requester.getId()));
        clubService.updateStatus(
                new UpdateClubStatusCommand(rejectedClubId, ClubStatus.REJECTED, "회칙 보완 필요", admin.getId()));
        AtomicReference<Long> newClubId = new AtomicReference<>();
        CountDownLatch resubmitted = new CountDownLatch(1);
        CountDownLatch cancelDone = new CountDownLatch(1);

        List<Throwable> failures = runConcurrently(
                () -> holdInTransaction(() -> newClubId.set(
                        clubRegistrationService.submit(builder.toCommand(requester.getId()))),
                        resubmitted, cancelDone),
                () -> {
                    awaitLatch(resubmitted);
                    try {
                        return attempt(() -> clubRegistrationService.cancelMine(requester.getId()));
                    } finally {
                        cancelDone.countDown();
                    }
                });

        assertThat(otherFinishedWhileHeld).as("취소는 다시 신청이 커밋될 때까지 끝나지 못한다").isFalse();
        assertThat(failures).isEmpty();
        assertThat(newClubId.get()).isNotNull().isNotEqualTo(rejectedClubId);
        for (Long clubId : List.of(rejectedClubId, newClubId.get())) {
            assertThat(jdbcTemplate.queryForObject(
                    "SELECT cancelled_at IS NOT NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                    .isTrue();
            assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM club WHERE id = ?",
                    Boolean.class, clubId)).isTrue();
            assertThat(jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM club_audit_event WHERE club_id = ? AND event_type = 'CLUB_CLOSED'",
                    Integer.class, clubId)).isEqualTo(1);
        }
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_registration WHERE requester_user_id = ?", Integer.class, requester.getId()))
                .isEqualTo(2);
    }

    /** work 를 한 트랜잭션에서 실행하고, 잠금을 쥔 채 상대가 끝나기를 최대 3초 기다린 뒤 커밋한다. */
    private Throwable holdInTransaction(Runnable work, CountDownLatch locked, CountDownLatch otherDone) {
        try {
            transactionTemplate.executeWithoutResult(txStatus -> {
                work.run();
                locked.countDown();
                try {
                    otherFinishedWhileHeld.set(otherDone.await(3, TimeUnit.SECONDS));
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

    private void awaitLatch(CountDownLatch latch) throws InterruptedException {
        assertThat(latch.await(20, TimeUnit.SECONDS)).as("상대 작업의 신호를 20초 안에 받는다").isTrue();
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
        List<Future<Throwable>> outcomes = pool.invokeAll(List.of(firstTask, secondTask), 20, TimeUnit.SECONDS);
        pool.shutdown();
        assertThat(outcomes).as("20초 안에 끝나지 못해 취소된 작업이 없다(멈춤은 실패로)").noneMatch(Future::isCancelled);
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
