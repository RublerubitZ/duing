package com.duing.domain.user.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import ch.qos.logback.classic.Level;
import ch.qos.logback.classic.Logger;
import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import com.duing.domain.user.exception.PhoneVerificationException;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

class MoPollThrottleTest {

    private static final String TOKEN = "token-a";
    private static final LocalDateTime NOW = LocalDateTime.of(2026, 1, 10, 12, 0);
    private static final int DAILY_CALL_LIMIT = 1_000;
    private static final int PER_IP_SHARE = DAILY_CALL_LIMIT / MoPollThrottle.PER_IP_SHARE_DIVISOR;
    /** 몫 도달 로그를 고르는 문구 — 80% 경보·전역 소진 로그와 겹치지 않는다. */
    private static final String SHARE_REACHED_LOG_MARKER = "하루 몫";

    private static final String CLIENT_IP = "203.0.113.7";
    private static final String OTHER_CLIENT_IP = "198.51.100.9";

    private final MoPollThrottle pollThrottle = new MoPollThrottle(DAILY_CALL_LIMIT);

    /** 예약마다 다른 IP — IP 몫에 먼저 걸리지 않고 전역 상한만 보게 한다. */
    private static String distinctIp(int index) {
        return "198.18." + (index / 256) + "." + (index % 256);
    }

    private static void reserveRepeatedly(MoPollThrottle throttle, String clientIp, int times, LocalDateTime now) {
        for (int call = 0; call < times; call++) {
            throttle.reserveDailyQuota(clientIp, now);
        }
    }

    private static List<ILoggingEvent> shareReachedEvents(ListAppender<ILoggingEvent> logAppender) {
        return logAppender.list.stream()
                .filter(logEvent -> logEvent.getFormattedMessage().contains(SHARE_REACHED_LOG_MARKER))
                .toList();
    }

    @Test
    @DisplayName("같은 세션의 Octomo 실호출은 2.5초 간격을 지켜야 한다 — 첫 호출 허용, 직후 거절, 간격 후 허용")
    void enforcesMinIntervalPerSession() {
        assertThat(pollThrottle.tryAcquire(TOKEN, NOW)).isTrue();
        assertThat(pollThrottle.tryAcquire(TOKEN, NOW.plusSeconds(1))).isFalse();
        assertThat(pollThrottle.tryAcquire(TOKEN, NOW.plus(MoPollThrottle.MIN_POLL_INTERVAL))).isTrue();
    }

    @Test
    @DisplayName("세션이 다르면 간격을 서로 공유하지 않는다")
    void sessionsAreIndependent() {
        assertThat(pollThrottle.tryAcquire("token-a", NOW)).isTrue();
        assertThat(pollThrottle.tryAcquire("token-b", NOW)).isTrue();
    }

    @Test
    @DisplayName("실호출이 누적되면 세션당 최소 간격이 넓어진다 — 5콜까지 2.5초, 8콜까지 4.5초, 이후 7.5초")
    void backoffLadderWidensIntervalWithGrantedCalls() {
        LocalDateTime pollCursor = NOW;
        assertThat(pollThrottle.tryAcquire(TOKEN, pollCursor)).isTrue(); // 1번째
        for (int grantedCall = 2; grantedCall <= MoPollThrottle.FAST_TIER_CALL_LIMIT; grantedCall++) {
            pollCursor = pollCursor.plus(MoPollThrottle.MIN_POLL_INTERVAL);
            assertThat(pollThrottle.tryAcquire(TOKEN, pollCursor)).isTrue(); // 2~5번째
        }
        // 6번째부터는 2.5초 간격으로는 거절되고 4.5초가 필요하다.
        assertThat(pollThrottle.tryAcquire(TOKEN, pollCursor.plus(MoPollThrottle.MIN_POLL_INTERVAL))).isFalse();
        for (int grantedCall = MoPollThrottle.FAST_TIER_CALL_LIMIT + 1;
                grantedCall <= MoPollThrottle.MID_TIER_CALL_LIMIT; grantedCall++) {
            pollCursor = pollCursor.plus(MoPollThrottle.MID_POLL_INTERVAL);
            assertThat(pollThrottle.tryAcquire(TOKEN, pollCursor)).isTrue(); // 6~8번째
        }
        // 9번째부터는 4.5초 간격으로도 거절되고 7.5초가 필요하다.
        assertThat(pollThrottle.tryAcquire(TOKEN, pollCursor.plus(MoPollThrottle.MID_POLL_INTERVAL))).isFalse();
        assertThat(pollThrottle.tryAcquire(TOKEN, pollCursor.plus(MoPollThrottle.SLOW_POLL_INTERVAL))).isTrue();
    }

    @Test
    @DisplayName("백오프 단계는 토큰별로 독립이다 — 한 세션이 느려져도 새 세션(재발급)은 빠른 간격으로 시작한다")
    void backoffLadderIsIndependentPerToken() {
        LocalDateTime pollCursor = NOW;
        for (int grantedCall = 1; grantedCall <= MoPollThrottle.MID_TIER_CALL_LIMIT; grantedCall++) {
            assertThat(pollThrottle.tryAcquire("slow-token", pollCursor)).isTrue();
            pollCursor = pollCursor.plus(MoPollThrottle.MID_POLL_INTERVAL);
        }
        // slow-token 은 이제 7.5초가 필요하지만, 새 토큰은 2.5초 간격으로 시작한다.
        assertThat(pollThrottle.tryAcquire("fresh-token", pollCursor)).isTrue();
        assertThat(pollThrottle.tryAcquire("fresh-token",
                pollCursor.plus(MoPollThrottle.MIN_POLL_INTERVAL))).isTrue();
    }

    @Test
    @DisplayName("사다리 각 티어는 프론트 폴링 백오프(3s/5s/8s)보다 0.5초 이상 좁고 경계(5·8콜)가 일치한다 — 헛폴링 방지 커플링 가드")
    void ladderStaysAlignedWithFrontendPollingBackoff() {
        // frontend/packages/hooks/src/auth.ts 의 phoneVerificationPollIntervalMs(3s/5s/8s, 경계 5·8)와
        // 커플링돼 있다 — 한쪽만 바꾸면 프론트 폴링이 스로틀에 걸려 벤더 미호출로 헛도는 구간이 생긴다.
        assertThat(MoPollThrottle.MIN_POLL_INTERVAL.toMillis()).isLessThanOrEqualTo(3000 - 500);
        assertThat(MoPollThrottle.MID_POLL_INTERVAL.toMillis()).isLessThanOrEqualTo(5000 - 500);
        assertThat(MoPollThrottle.SLOW_POLL_INTERVAL.toMillis()).isLessThanOrEqualTo(8000 - 500);
        assertThat(MoPollThrottle.FAST_TIER_CALL_LIMIT).isEqualTo(5);
        assertThat(MoPollThrottle.MID_TIER_CALL_LIMIT).isEqualTo(8);
    }

    @Test
    @DisplayName("전역 일일 상한(1,000콜)을 넘기면 503 을 던지고, 날짜가 바뀌면 카운터가 리셋된다")
    void dailyQuotaLimitsAndRollsOver() {
        for (int call = 0; call < DAILY_CALL_LIMIT; call++) {
            pollThrottle.reserveDailyQuota(distinctIp(call), NOW);
        }
        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollQuotaExceededException.class);
        assertThatCode(() -> pollThrottle.reserveDailyQuota(distinctIp(0), NOW.plusDays(1)))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("일일 상한은 설정값(mo.daily-call-limit)으로 조절된다 — 피크 시즌 env 상향용")
    void dailyLimitIsConfigurable() {
        MoPollThrottle smallLimitThrottle = new MoPollThrottle(10);
        for (int call = 0; call < 10; call++) {
            smallLimitThrottle.reserveDailyQuota(distinctIp(call), NOW);
        }
        assertThatThrownBy(() -> smallLimitThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollQuotaExceededException.class);
    }

    @Test
    @DisplayName("소진 80% 도달 시 하루 1회만 조기 경보를 남기고, 날짜가 바뀌면 다시 경보할 수 있다")
    void warnsOnceAtEightyPercentPerDay() {
        Logger throttleLogger = (Logger) LoggerFactory.getLogger(MoPollThrottle.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        throttleLogger.addAppender(logAppender);
        try {
            MoPollThrottle smallLimitThrottle = new MoPollThrottle(10);
            // 상한 10 의 80% = 8번째 예약에서 경보 1회, 이후 소진까지 추가 경보 없음.
            for (int call = 0; call < 10; call++) {
                smallLimitThrottle.reserveDailyQuota(distinctIp(call), NOW);
            }
            long warningCount = logAppender.list.stream()
                    .filter(logEvent -> logEvent.getFormattedMessage().contains("80%"))
                    .count();
            assertThat(warningCount).isEqualTo(1);

            // 날짜 롤오버 후 다시 80% 에 도달하면 재경보한다.
            for (int call = 0; call < 8; call++) {
                smallLimitThrottle.reserveDailyQuota(distinctIp(call), NOW.plusDays(1));
            }
            long warningCountAfterRollover = logAppender.list.stream()
                    .filter(logEvent -> logEvent.getFormattedMessage().contains("80%"))
                    .count();
            assertThat(warningCountAfterRollover).isEqualTo(2);
        } finally {
            throttleLogger.detachAppender(logAppender);
        }
    }

    @Test
    @DisplayName("벤더 429 는 하루 첫 건만 ERROR 로 남기고 이후는 WARN 이며, 날짜가 바뀌면 다시 ERROR 다")
    void logsVendorRejectionAsErrorOncePerDay() {
        Logger throttleLogger = (Logger) LoggerFactory.getLogger(MoPollThrottle.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        throttleLogger.addAppender(logAppender);
        try {
            for (LocalDateTime rejectedAt : List.of(NOW, NOW.plusHours(1), NOW.plusHours(2), NOW.plusDays(1))) {
                pollThrottle.reserveDailyQuota(CLIENT_IP, rejectedAt);
                pollThrottle.releaseDailyQuota(CLIENT_IP, rejectedAt);
                pollThrottle.logVendorRejection("HTTP 429");
            }
            assertThat(logAppender.list).extracting(ILoggingEvent::getLevel)
                    .containsExactly(Level.ERROR, Level.WARN, Level.WARN, Level.ERROR);
        } finally {
            throttleLogger.detachAppender(logAppender);
        }
    }

    @Test
    @DisplayName("동시 예약이 몰려도 일일 상한을 정확히 지킨다 — 초과분은 전부 거절된다")
    void concurrentReservationsRespectDailyLimit() throws InterruptedException {
        int threadCount = 32;
        int attemptsPerThread = 40; // 32×40 = 1,280 > 1,000
        ExecutorService executor = Executors.newFixedThreadPool(threadCount);
        CountDownLatch startLatch = new CountDownLatch(1);
        AtomicInteger grantedCount = new AtomicInteger();
        for (int thread = 0; thread < threadCount; thread++) {
            String threadClientIp = distinctIp(thread); // 스레드별 IP — IP 몫이 아니라 전역 상한을 겨룬다.
            executor.submit(() -> {
                try {
                    startLatch.await();
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return;
                }
                for (int attempt = 0; attempt < attemptsPerThread; attempt++) {
                    try {
                        pollThrottle.reserveDailyQuota(threadClientIp, NOW);
                        grantedCount.incrementAndGet();
                    } catch (PhoneVerificationException.SmsPollQuotaExceededException rejected) {
                        // 상한 초과 — 기대되는 거절.
                    }
                }
            });
        }
        startLatch.countDown();
        executor.shutdown();
        assertThat(executor.awaitTermination(30, TimeUnit.SECONDS)).isTrue();
        assertThat(grantedCount.get()).isEqualTo(DAILY_CALL_LIMIT);
    }

    @Test
    @DisplayName("실패한 벤더 호출의 쿼터는 반환된다 — 같은 날짜에만 유효하다")
    void releaseDailyQuotaRefundsSameDayOnly() {
        for (int call = 0; call < DAILY_CALL_LIMIT; call++) {
            pollThrottle.reserveDailyQuota(distinctIp(call), NOW);
        }
        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollQuotaExceededException.class);

        // 반환은 예약한 IP 로 한다 — 실패한 콜을 예약한 그 요청자의 몫과 전역이 함께 돌아온다.
        pollThrottle.releaseDailyQuota(distinctIp(0), NOW);
        assertThatCode(() -> pollThrottle.reserveDailyQuota(distinctIp(0), NOW)).doesNotThrowAnyException();

        // 다른 날짜의 반환은 현재 카운터에 영향을 주지 않는다 — 다시 만석이라 초과는 거절.
        pollThrottle.releaseDailyQuota(distinctIp(0), NOW.minusDays(1));
        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollQuotaExceededException.class);
    }

    @Test
    @DisplayName("예약 없이 반환해도 카운터가 음수가 되어 상한이 늘어나지 않는다")
    void releaseWithoutReserveDoesNotExtendLimit() {
        pollThrottle.releaseDailyQuota(CLIENT_IP, NOW); // 카운터 미가동 상태 — 무시돼야 한다.
        for (int call = 0; call < DAILY_CALL_LIMIT; call++) {
            pollThrottle.reserveDailyQuota(distinctIp(call), NOW);
        }
        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollQuotaExceededException.class);
    }

    @Test
    @DisplayName("추적 토큰이 임계를 넘으면 오래된 간격 엔트리를 지연 정리한다 — 무한 누적 방지")
    void sweepEvictsStaleTokenEntries() {
        for (int index = 0; index <= MoPollThrottle.TOKEN_SWEEP_THRESHOLD; index++) {
            pollThrottle.tryAcquire("stale-" + index, NOW);
        }
        assertThat(pollThrottle.trackedTokenCount()).isGreaterThan(MoPollThrottle.TOKEN_SWEEP_THRESHOLD);

        // 보존 기간을 넘긴 시점의 새 폴링이 정리를 트리거한다 — 오래된 엔트리는 전부 제거되고 새 것만 남는다.
        pollThrottle.tryAcquire("fresh", NOW.plus(MoPollThrottle.TOKEN_ENTRY_RETENTION).plusSeconds(1));

        assertThat(pollThrottle.trackedTokenCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("일일 사용량 읽기는 오늘 예약된 실호출 수와 자체 상한을 함께 돌려준다(운영 모니터링용)")
    void dailyUsageReportsTodaysReservedCallsAndLimit() {
        assertThat(pollThrottle.dailyUsage(NOW)).isEqualTo(new MoPollThrottle.DailyUsage(0, DAILY_CALL_LIMIT));

        pollThrottle.reserveDailyQuota(CLIENT_IP, NOW);
        pollThrottle.reserveDailyQuota(CLIENT_IP, NOW);
        pollThrottle.reserveDailyQuota(CLIENT_IP, NOW);

        assertThat(pollThrottle.dailyUsage(NOW)).isEqualTo(new MoPollThrottle.DailyUsage(3, DAILY_CALL_LIMIT));
    }

    @Test
    @DisplayName("날짜가 바뀐 뒤 첫 예약 전에 읽어도 전날 카운터가 아니라 0 으로 읽힌다(자정 롤오버를 읽기에도 반영)")
    void dailyUsageReadsZeroAfterMidnightBeforeFirstReservation() {
        pollThrottle.reserveDailyQuota(CLIENT_IP, NOW);

        assertThat(pollThrottle.dailyUsage(NOW.plusDays(1))).isEqualTo(new MoPollThrottle.DailyUsage(0, DAILY_CALL_LIMIT));
        // 예약이 없었으니 전날 카운터는 아직 남아 있다 — 같은 날로 다시 읽으면 1.
        assertThat(pollThrottle.dailyUsage(NOW)).isEqualTo(new MoPollThrottle.DailyUsage(1, DAILY_CALL_LIMIT));
    }

    @Test
    @DisplayName("reset 은 간격 기록·일일 카운터·IP 몫을 모두 초기화한다 (통합 테스트 격리용)")
    void resetClearsState() {
        pollThrottle.tryAcquire(TOKEN, NOW);
        reserveRepeatedly(pollThrottle, CLIENT_IP, PER_IP_SHARE, NOW);
        for (int call = PER_IP_SHARE; call < DAILY_CALL_LIMIT; call++) {
            pollThrottle.reserveDailyQuota(distinctIp(call), NOW);
        }
        pollThrottle.reset();
        assertThat(pollThrottle.tryAcquire(TOKEN, NOW.plusSeconds(1))).isTrue();
        assertThatCode(() -> pollThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW)).doesNotThrowAnyException();
        // 몫을 채웠던 IP 도 다시 예약된다.
        assertThatCode(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, NOW)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("한 IP 가 하루 몫(전역 상한의 1/5)을 다 쓰면 그 IP 만 네트워크 안내 예외로 거절되고, 다른 IP 는 계속 예약된다")
    void ipShareRejectsOnlyThatIp() {
        assertThat(PER_IP_SHARE).isEqualTo(200);
        reserveRepeatedly(pollThrottle, CLIENT_IP, PER_IP_SHARE, NOW);

        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);
        assertThatCode(() -> pollThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("IP 몫 거절은 일일 사용량을 올리지 않고 전역 소진 경보도 남기지 않는다")
    void ipShareRejectionLeavesGlobalCounterAndExhaustionAlertUntouched() {
        Logger throttleLogger = (Logger) LoggerFactory.getLogger(MoPollThrottle.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        throttleLogger.addAppender(logAppender);
        try {
            reserveRepeatedly(pollThrottle, CLIENT_IP, PER_IP_SHARE, NOW);
            for (int attempt = 0; attempt < 5; attempt++) {
                assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, NOW))
                        .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);
            }

            assertThat(pollThrottle.dailyUsage(NOW).usedCalls()).isEqualTo(PER_IP_SHARE);
            assertThat(logAppender.list).noneMatch(logEvent -> logEvent.getFormattedMessage().contains("소진"));
        } finally {
            throttleLogger.detachAppender(logAppender);
        }
    }

    @Test
    @DisplayName("같은 /64 의 서로 다른 IPv6 주소는 한 몫을 나눠 쓰고, /64 가 다르면 따로 센다")
    void ipv6AddressesInSameSlash64ShareOneQuota() {
        for (int call = 0; call < PER_IP_SHARE; call++) {
            pollThrottle.reserveDailyQuota("2001:db8:abcd:12::" + Integer.toHexString(call + 1), NOW);
        }

        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota("2001:db8:abcd:12:ffff::9", NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);
        assertThatCode(() -> pollThrottle.reserveDailyQuota("2001:db8:abcd:13::1", NOW)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("IP 를 알 수 없는 요청(null·빈 값)은 하나의 몫으로 묶인다")
    void missingClientIpsShareOneQuota() {
        for (int call = 0; call < PER_IP_SHARE; call++) {
            pollThrottle.reserveDailyQuota(call % 2 == 0 ? null : "", NOW);
        }

        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(null, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);
        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(" ", NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);
    }

    @Test
    @DisplayName("반환은 그 IP 의 몫과 전역을 함께 되돌린다 — 예약이 없는 IP 나 다른 날짜의 반환은 아무것도 내리지 않는다")
    void releaseRefundsIpShareTogetherWithGlobal() {
        reserveRepeatedly(pollThrottle, CLIENT_IP, PER_IP_SHARE, NOW);

        pollThrottle.releaseDailyQuota(OTHER_CLIENT_IP, NOW);
        assertThat(pollThrottle.dailyUsage(NOW).usedCalls()).isEqualTo(PER_IP_SHARE);

        pollThrottle.releaseDailyQuota(CLIENT_IP, NOW.minusDays(1));
        assertThat(pollThrottle.dailyUsage(NOW).usedCalls()).isEqualTo(PER_IP_SHARE);
        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);

        pollThrottle.releaseDailyQuota(CLIENT_IP, NOW);
        assertThat(pollThrottle.dailyUsage(NOW).usedCalls()).isEqualTo(PER_IP_SHARE - 1);
        assertThatCode(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, NOW)).doesNotThrowAnyException();
        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);

        // 0 이 된 키는 지워진다 — 같은 IP 로 한 번 더 반환해도 다른 IP 의 예약까지 내려가지 않는다(IP 합 = 전역).
        MoPollThrottle twoIpThrottle = new MoPollThrottle(DAILY_CALL_LIMIT);
        twoIpThrottle.reserveDailyQuota(CLIENT_IP, NOW);
        twoIpThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW);
        twoIpThrottle.releaseDailyQuota(CLIENT_IP, NOW);
        twoIpThrottle.releaseDailyQuota(CLIENT_IP, NOW);
        assertThat(twoIpThrottle.dailyUsage(NOW).usedCalls()).isEqualTo(1);
    }

    @Test
    @DisplayName("날짜가 바뀌면 IP 몫과 그날 첫 몫 도달 ERROR 가 초기화된다")
    void ipShareAndErrorAlertResetOnRollover() {
        Logger throttleLogger = (Logger) LoggerFactory.getLogger(MoPollThrottle.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        throttleLogger.addAppender(logAppender);
        try {
            reserveRepeatedly(pollThrottle, CLIENT_IP, PER_IP_SHARE, NOW);
            assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, NOW))
                    .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);

            LocalDateTime nextDay = NOW.plusDays(1);
            reserveRepeatedly(pollThrottle, CLIENT_IP, PER_IP_SHARE, nextDay);
            assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, nextDay))
                    .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);

            assertThat(shareReachedEvents(logAppender))
                    .extracting(ILoggingEvent::getLevel)
                    .containsExactly(Level.ERROR, Level.ERROR);
        } finally {
            throttleLogger.detachAppender(logAppender);
        }
    }

    @Test
    @DisplayName("전역 상한이 소진되면 처음 보는 IP 도, 몫을 다 쓴 IP 도 기존 전역 소진 예외로 거절된다")
    void globalExhaustionTakesPrecedenceOverIpShare() {
        reserveRepeatedly(pollThrottle, CLIENT_IP, PER_IP_SHARE, NOW);
        for (int call = PER_IP_SHARE; call < DAILY_CALL_LIMIT; call++) {
            pollThrottle.reserveDailyQuota(distinctIp(call), NOW);
        }

        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollQuotaExceededException.class);
        assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollQuotaExceededException.class);
    }

    @Test
    @DisplayName("몫 도달 로그는 키마다 한 번 남는다 — 그날 첫 키는 ERROR, 다음 키는 WARN, 거절에는 없고 IP 는 대역만 싣는다")
    void logsIpShareReachedOncePerKeyWithMaskedRange() {
        Logger throttleLogger = (Logger) LoggerFactory.getLogger(MoPollThrottle.class);
        ListAppender<ILoggingEvent> logAppender = new ListAppender<>();
        logAppender.start();
        throttleLogger.addAppender(logAppender);
        try {
            reserveRepeatedly(pollThrottle, CLIENT_IP, PER_IP_SHARE - 1, NOW);
            assertThat(shareReachedEvents(logAppender)).isEmpty();

            pollThrottle.reserveDailyQuota(CLIENT_IP, NOW);
            assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(CLIENT_IP, NOW))
                    .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);
            reserveRepeatedly(pollThrottle, OTHER_CLIENT_IP, PER_IP_SHARE, NOW);
            assertThatThrownBy(() -> pollThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW))
                    .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);

            List<ILoggingEvent> shareReachedEvents = shareReachedEvents(logAppender);
            assertThat(shareReachedEvents)
                    .extracting(ILoggingEvent::getLevel)
                    .containsExactly(Level.ERROR, Level.WARN);
            assertThat(shareReachedEvents.get(0).getFormattedMessage())
                    .contains("203.0.113.x", String.valueOf(PER_IP_SHARE))
                    .doesNotContain(CLIENT_IP);
            assertThat(shareReachedEvents.get(1).getFormattedMessage())
                    .contains("198.51.100.x")
                    .doesNotContain(OTHER_CLIENT_IP);
        } finally {
            throttleLogger.detachAppender(logAppender);
        }
    }

    @Test
    @DisplayName("상한이 작아 1/5 이 1 보다 작아도 IP 몫은 최소 1건이다")
    void ipShareIsAtLeastOne() {
        MoPollThrottle smallLimitThrottle = new MoPollThrottle(3);

        assertThatCode(() -> smallLimitThrottle.reserveDailyQuota(CLIENT_IP, NOW)).doesNotThrowAnyException();
        assertThatThrownBy(() -> smallLimitThrottle.reserveDailyQuota(CLIENT_IP, NOW))
                .isExactlyInstanceOf(PhoneVerificationException.SmsPollNetworkQuotaExceededException.class);
        assertThatCode(() -> smallLimitThrottle.reserveDailyQuota(OTHER_CLIENT_IP, NOW)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("같은 IP 로 동시 예약이 몰려도 그 IP 의 몫을 넘지 않는다")
    void concurrentReservationsFromOneIpRespectIpShare() throws InterruptedException {
        int threadCount = 32;
        int attemptsPerThread = 10; // 32×10 = 320 > 몫 200
        ExecutorService executor = Executors.newFixedThreadPool(threadCount);
        CountDownLatch startLatch = new CountDownLatch(1);
        AtomicInteger grantedCount = new AtomicInteger();
        for (int thread = 0; thread < threadCount; thread++) {
            executor.submit(() -> {
                try {
                    startLatch.await();
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                    return;
                }
                for (int attempt = 0; attempt < attemptsPerThread; attempt++) {
                    try {
                        pollThrottle.reserveDailyQuota(CLIENT_IP, NOW);
                        grantedCount.incrementAndGet();
                    } catch (PhoneVerificationException.SmsPollNetworkQuotaExceededException rejected) {
                        // 몫 초과 — 기대되는 거절.
                    }
                }
            });
        }
        startLatch.countDown();
        executor.shutdown();
        assertThat(executor.awaitTermination(30, TimeUnit.SECONDS)).isTrue();
        assertThat(grantedCount.get()).isEqualTo(PER_IP_SHARE);
        assertThat(pollThrottle.dailyUsage(NOW).usedCalls()).isEqualTo(PER_IP_SHARE);
    }
}
