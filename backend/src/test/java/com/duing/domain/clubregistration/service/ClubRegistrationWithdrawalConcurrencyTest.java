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
import com.duing.domain.user.entity.User;
import com.duing.domain.user.exception.UserException;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.service.UserService;
import java.util.List;
import java.util.Objects;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 탈퇴 × 총동연 승인(스펙 §4·§7-5) — 탈퇴가 뒤면 승인된 동아리를 보고 회장 검사로 전체 롤백, 탈퇴가 먼저면 승인이 404.
 * 탈퇴 × 같은 학생의 취소 — users 행 잠금에서 직렬화돼 취소는 탈퇴가 커밋된 뒤 사라진 사용자를 보고 끝난다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubRegistrationWithdrawalConcurrencyTest extends IntegrationTestBase {

    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubService clubService;
    @Autowired UserService userService;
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
    @DisplayName("총동연 승인이 동아리를 잠근 채 커밋하면 뒤이은 탈퇴는 자동 취소를 건너뛰고 회장 검사로 전체 롤백된다")
    void approvalFirstMakesWithdrawalRollBack() throws Exception {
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
                        return attempt(() -> userService.withdraw(requester.getId()));
                    } finally {
                        studentDone.countDown();
                    }
                });

        assertThat(otherFinishedWhileHeld).as("탈퇴는 승인이 커밋될 때까지 끝나지 못한다").isFalse();
        assertThat(failures).singleElement().isInstanceOf(UserException.LeaderCannotWithdrawException.class);
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NULL FROM users WHERE id = ?",
                Boolean.class, requester.getId())).isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ? AND deleted_at IS NULL",
                String.class, clubId)).isEqualTo("ACTIVE");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isTrue();
    }

    @Test
    @DisplayName("탈퇴가 신청을 자동 취소하고 커밋하면 뒤이은 총동연 승인은 동아리를 찾지 못해 404 로 끝난다")
    void withdrawalFirstMakesApprovalNotFound() throws Exception {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        CountDownLatch studentLocked = new CountDownLatch(1);
        CountDownLatch adminDone = new CountDownLatch(1);

        List<Throwable> failures = runConcurrently(
                () -> holdInTransaction(() -> userService.withdraw(requester.getId()), studentLocked, adminDone),
                () -> {
                    awaitLatch(studentLocked);
                    try {
                        return attempt(() -> clubService.updateStatus(
                                new UpdateClubStatusCommand(clubId, ClubStatus.ACTIVE, null, admin.getId())));
                    } finally {
                        adminDone.countDown();
                    }
                });

        assertThat(otherFinishedWhileHeld).as("총동연 승인은 탈퇴가 커밋될 때까지 끝나지 못한다").isFalse();
        assertThat(failures).singleElement().isInstanceOf(ClubException.ClubNotFoundException.class);
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM users WHERE id = ?",
                Boolean.class, requester.getId())).isTrue();
    }

    @Test
    @DisplayName("탈퇴가 신청을 자동 취소하고 커밋 전이면 같은 학생의 취소는 users 행 잠금에서 기다렸다가 사라진 사용자를 보고 끝나며 취소는 한 번만 남는다")
    void withdrawalFirstMakesCancellationUserNotFound() throws Exception {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        CountDownLatch withdrawalLocked = new CountDownLatch(1);
        CountDownLatch cancelDone = new CountDownLatch(1);

        List<Throwable> failures = runConcurrently(
                () -> holdInTransaction(() -> userService.withdraw(requester.getId()), withdrawalLocked, cancelDone),
                () -> {
                    awaitLatch(withdrawalLocked);
                    try {
                        return attempt(() -> clubRegistrationService.cancelMine(requester.getId()));
                    } finally {
                        cancelDone.countDown();
                    }
                });

        assertThat(otherFinishedWhileHeld).as("취소는 탈퇴가 커밋될 때까지 끝나지 못한다").isFalse();
        assertThat(failures).singleElement().isInstanceOf(UserException.UserNotFoundException.class);
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM users WHERE id = ?",
                Boolean.class, requester.getId())).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NOT NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_audit_event WHERE club_id = ? AND event_type = 'CLUB_CLOSED'",
                Integer.class, clubId)).isEqualTo(1);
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
