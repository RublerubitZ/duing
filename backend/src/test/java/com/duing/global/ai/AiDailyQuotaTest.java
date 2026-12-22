package com.duing.global.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.global.ai.AiCallException.Reason;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class AiDailyQuotaTest {

    /** 08:59 KST = 전날 23:59 UTC. */
    private static final Instant BEFORE_RESET = Instant.parse("2026-12-22T23:59:00Z");
    private static final Instant AFTER_RESET = Instant.parse("2026-12-23T00:00:00Z");

    private Instant now = BEFORE_RESET;
    // 운영과 같이 서울 시간대 시계를 준다 — UTC 로 바꿔 읽지 않으면 날짜 전환 테스트가 깨진다.
    private final Clock seoulClock = new Clock() {
        @Override public ZoneId getZone() { return ZoneId.of("Asia/Seoul"); }
        @Override public Clock withZone(ZoneId zone) { throw new UnsupportedOperationException(); }
        @Override public Instant instant() { return now; }
    };
    private final AiDailyQuota aiDailyQuota = new AiDailyQuota(seoulClock);

    @Test
    @DisplayName("한 동아리는 하루 3번까지 쓰고, 다른 동아리의 몫은 줄지 않는다")
    void clubLimitIsPerClub() {
        reserveTimes(1L, 3);

        assertRejected(AiFeature.RECRUITMENT_DRAFT, 1L, Reason.OWNER_LIMIT);
        assertThatCode(() -> aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, 2L)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("전체가 하루 60번을 다 쓰면 아직 쓰지 않은 동아리도 거절된다")
    void totalLimitStopsEveryClub() {
        for (long clubId = 1; clubId <= 20; clubId++) {
            reserveTimes(clubId, 3);
        }

        assertRejected(AiFeature.RECRUITMENT_DRAFT, 21L, Reason.TOTAL_LIMIT);
    }

    @Test
    @DisplayName("한국 자정에는 그대로이고 오전 9시에 다시 채워진다")
    void resetsAtNineInSeoul() {
        now = Instant.parse("2026-12-22T14:59:00Z"); // 23:59 KST
        reserveTimes(1L, 3);
        now = Instant.parse("2026-12-22T15:00:00Z"); // 00:00 KST
        assertRejected(AiFeature.RECRUITMENT_DRAFT, 1L, Reason.OWNER_LIMIT);

        now = AFTER_RESET; // 09:00 KST
        assertThatCode(() -> aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, 1L)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("돌려준 횟수는 동아리와 전체에서 모두 다시 쓸 수 있다")
    void releaseRestoresBothCounts() {
        for (long clubId = 1; clubId <= 19; clubId++) {
            reserveTimes(clubId, 3);
        }
        reserveTimes(20L, 2);
        AiDailyQuota.Reservation lastReservation = aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, 20L);

        aiDailyQuota.release(lastReservation);

        assertThatCode(() -> aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, 20L)).doesNotThrowAnyException();
        assertRejected(AiFeature.RECRUITMENT_DRAFT, 21L, Reason.TOTAL_LIMIT);
    }

    @Test
    @DisplayName("오전 9시를 넘겨 돌려준 횟수는 버려, 새 날의 몫이 3번보다 늘지 않는다")
    void releaseAfterResetIsDiscarded() {
        AiDailyQuota.Reservation yesterdayReservation = aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, 1L);
        now = AFTER_RESET;
        reserveTimes(1L, 3);

        aiDailyQuota.release(yesterdayReservation);

        assertRejected(AiFeature.RECRUITMENT_DRAFT, 1L, Reason.OWNER_LIMIT);
    }

    @Test
    @DisplayName("한꺼번에 몰려도 한 동아리에 3번까지만 허용된다")
    void concurrentReservationsStayWithinLimit() throws InterruptedException {
        AtomicInteger grantedCount = new AtomicInteger();
        try (ExecutorService executor = Executors.newFixedThreadPool(16)) {
            for (int attempt = 0; attempt < 200; attempt++) {
                executor.submit(() -> {
                    aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, 1L);
                    grantedCount.incrementAndGet();
                });
            }
            executor.shutdown();
            assertThat(executor.awaitTermination(10, TimeUnit.SECONDS)).isTrue();
        }

        assertThat(grantedCount).hasValue(3);
    }

    @Test
    @DisplayName("추천은 한 사람 3번·전체 200번이고, 초안을 다 써도 줄지 않는다")
    void featuresDoNotShareCounts() {
        reserveTimes(1L, 3);
        assertThat(List.of(1, 2, 3)).map(attempt -> reserveRecommendation(1L).remaining()).containsExactly(2, 1, 0);
        assertRejected(AiFeature.CLUB_RECOMMENDATION, 1L, Reason.OWNER_LIMIT);

        for (long userId = 2; userId <= 198; userId++) {
            reserveRecommendation(userId);
        }
        assertRejected(AiFeature.CLUB_RECOMMENDATION, 199L, Reason.TOTAL_LIMIT);
        assertThatCode(() -> aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, 2L)).doesNotThrowAnyException();
    }

    private AiDailyQuota.Reservation reserveRecommendation(long userId) {
        return aiDailyQuota.reserve(AiFeature.CLUB_RECOMMENDATION, userId);
    }

    private void assertRejected(AiFeature feature, long ownerId, Reason reason) {
        assertThatThrownBy(() -> aiDailyQuota.reserve(feature, ownerId))
                .isInstanceOfSatisfying(AiCallException.class,
                        rejection -> assertThat(rejection.getReason()).isEqualTo(reason));
    }

    private void reserveTimes(long clubId, int times) {
        for (int count = 0; count < times; count++) {
            aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, clubId);
        }
    }
}
