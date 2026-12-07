package com.duing.domain.notification.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.notice.broadcast.entity.NoticeBroadcast;
import com.duing.domain.notice.broadcast.entity.NoticeBroadcastRead;
import com.duing.domain.notice.broadcast.exception.NoticeBroadcastException;
import com.duing.domain.notice.broadcast.repository.NoticeBroadcastReadRepository;
import com.duing.domain.notice.broadcast.repository.NoticeBroadcastRepository;
import com.duing.domain.notice.entity.Notice;
import com.duing.domain.notice.entity.NoticeCategory;
import com.duing.domain.notice.entity.NoticeContentFormat;
import com.duing.domain.notice.entity.NoticeVisibility;
import com.duing.domain.notice.repository.NoticeRepository;
import com.duing.domain.user.repository.UserRepository;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 전체 알림 한 건 읽음이 이미 있는 읽음 행·'모두 읽음'과 겹쳐도 기본 키 충돌 없이 끝나는지 본다(#1772).
 * 경합은 '모두 읽음' 트랜잭션이 같은 행을 넣고 커밋하지 않은 채, 한 건 읽음이 그 행의 잠금 대기에 들어간 것(pg_locks)을 본 뒤에야
 * 커밋하는 결정적 형태로 재현한다 — 확인 뒤 저장 구현은 커밋된 행과 부딪혀 기본 키 위반으로 실패한다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class GeneralNotificationServiceMarkBroadcastReadTest extends IntegrationTestBase {

    @Autowired NotificationService notificationService;
    @Autowired NoticeBroadcastRepository broadcastRepository;
    @Autowired NoticeBroadcastReadRepository broadcastReadRepository;
    @Autowired NoticeRepository noticeRepository;
    @Autowired UserRepository userRepository;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired JdbcTemplate jdbcTemplate;

    @Test
    @DisplayName("이미 읽은 전체 알림을 다시 읽음 처리해도 오류 없이 끝나고 읽음 행은 하나로 남는다")
    void markingAlreadyReadBroadcastIsIdempotent() {
        Long userId = saveStudent();
        Long broadcastId = saveBroadcast();
        broadcastReadRepository.saveAndFlush(new NoticeBroadcastRead(broadcastId, userId));

        notificationService.markBroadcastRead(userId, broadcastId);
        notificationService.markBroadcastRead(userId, broadcastId);

        assertThat(readRowCount(broadcastId, userId)).isEqualTo(1);
    }

    @Test
    @DisplayName("읽지 않은 전체 알림을 읽음 처리하면 읽음 행이 하나 생긴다")
    void markingUnreadBroadcastInsertsOneRow() {
        Long userId = saveStudent();
        Long broadcastId = saveBroadcast();

        notificationService.markBroadcastRead(userId, broadcastId);

        assertThat(readRowCount(broadcastId, userId)).isEqualTo(1);
    }

    @Test
    @DisplayName("없는 전체 알림을 읽음 처리하면 전체 알림 없음 예외가 나고 읽음 행은 생기지 않는다")
    void markingMissingBroadcastThrowsNotFound() {
        Long userId = saveStudent();

        assertThatThrownBy(() -> notificationService.markBroadcastRead(userId, Long.MAX_VALUE))
                .isInstanceOf(NoticeBroadcastException.NoticeBroadcastNotFoundException.class);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notice_broadcast_read WHERE user_id = ?", Integer.class, userId)).isZero();
    }

    @Test
    @DisplayName("'모두 읽음'이 같은 읽음 행을 넣고 커밋하기 전에 한 건 읽음이 들어와도, 기다렸다가 오류 없이 끝나고 행은 하나다")
    void markingBroadcastWhileMarkAllReadIsUncommittedSucceeds() throws Exception {
        Long userId = saveStudent();
        Long broadcastId = saveBroadcast();

        CountDownLatch markAllInserted = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        Future<Throwable> markAll;
        Future<Throwable> markOne;
        try {
            // '모두 읽음'은 바깥 트랜잭션에 합류해, 한 건 읽음이 읽음 행 잠금 대기에 들어간 것을 본 뒤에야 커밋한다.
            markAll = pool.submit(() -> capture(() -> transactionTemplate.executeWithoutResult(txStatus -> {
                notificationService.markAllRead(userId);
                markAllInserted.countDown();
                awaitBlockedLock();
            })));
            markOne = pool.submit(() -> {
                if (!markAllInserted.await(10, TimeUnit.SECONDS)) {
                    throw new IllegalStateException("'모두 읽음'이 제한 시간 안에 읽음 행을 넣지 않았다.");
                }
                return capture(() -> notificationService.markBroadcastRead(userId, broadcastId));
            });
        } finally {
            pool.shutdown();
        }
        assertThat(pool.awaitTermination(20, TimeUnit.SECONDS)).as("두 요청이 시간 안에 끝난다").isTrue();

        assertThat(markAll.get(1, TimeUnit.SECONDS))
                .as("'모두 읽음'은 한 건 읽음이 잠금 대기에 들어간 것을 본 뒤 커밋된다 — 대기가 없으면 시간 초과 예외")
                .isNull();
        assertThat(markOne.get(1, TimeUnit.SECONDS))
                .as("한 건 읽음은 커밋된 읽음 행과 부딪혀도 기본 키 위반 없이 끝난다")
                .isNull();
        assertThat(readRowCount(broadcastId, userId)).isEqualTo(1);
    }

    private Throwable capture(Runnable action) {
        try {
            action.run();
            return null;
        } catch (Throwable failure) {
            return failure;
        }
    }

    private void awaitBlockedLock() {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            Integer blocked = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM pg_locks WHERE NOT granted", Integer.class);
            if (blocked != null && blocked > 0) {
                return;
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("잠금 대기 폴링이 중단되었다.", interrupted);
            }
        }
        throw new IllegalStateException("한 건 읽음이 제한 시간 안에 읽음 행 잠금 대기에 들어가지 않았다.");
    }

    private int readRowCount(Long broadcastId, Long userId) {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notice_broadcast_read WHERE broadcast_id = ? AND user_id = ?",
                Integer.class, broadcastId, userId);
    }

    private Long saveStudent() {
        return userRepository.save(UserFixture.unique()).getId();
    }

    private Long saveBroadcast() {
        Long authorId = userRepository.save(UserFixture.admin()).getId();
        Notice notice = noticeRepository.save(Notice.create(
                "공지", "요약", "본문", "https://example.com/cover.png", null,
                NoticeCategory.GENERAL, List.of(),
                NoticeVisibility.PUBLIC, null, false, null, true,
                null, null, null, null, null, NoticeContentFormat.MARKDOWN, authorId));
        return broadcastRepository.saveAndFlush(NoticeBroadcast.snapshot(
                notice.getId(), "전체 알림", "내용", "/notices/" + notice.getId())).getId();
    }
}
