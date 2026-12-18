package com.duing.domain.user.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.domain.user.exception.UserException;
import java.time.LocalDateTime;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class KakaoAuthRateLimiterTest {

    private static final LocalDateTime NOW = LocalDateTime.of(2026, 12, 18, 10, 0, 0);
    private static final String CLIENT_IP = "203.0.113.7";

    private final KakaoAuthRateLimiter kakaoAuthRateLimiter = new KakaoAuthRateLimiter();

    @Test
    @DisplayName("같은 IP 의 요청은 1분에 60번까지 받고 61번째는 거절한다")
    void rejectsRequestOverLimitWithinMinute() {
        for (int requestCount = 0; requestCount < KakaoAuthRateLimiter.PER_MINUTE_LIMIT; requestCount++) {
            kakaoAuthRateLimiter.assertAndRecord(CLIENT_IP, NOW.plusSeconds(requestCount));
        }

        assertThatThrownBy(() -> kakaoAuthRateLimiter.assertAndRecord(CLIENT_IP, NOW.plusSeconds(30)))
                .isInstanceOf(UserException.KakaoRateLimitedException.class);
    }

    @Test
    @DisplayName("1분이 지나면 다시 받는다")
    void acceptsAgainAfterWindowPasses() {
        for (int requestCount = 0; requestCount < KakaoAuthRateLimiter.PER_MINUTE_LIMIT; requestCount++) {
            kakaoAuthRateLimiter.assertAndRecord(CLIENT_IP, NOW);
        }

        assertThatCode(() -> kakaoAuthRateLimiter.assertAndRecord(CLIENT_IP, NOW.plusMinutes(1)))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("다른 IP 는 서로의 한도를 쓰지 않는다")
    void countsEachIpSeparately() {
        for (int requestCount = 0; requestCount < KakaoAuthRateLimiter.PER_MINUTE_LIMIT; requestCount++) {
            kakaoAuthRateLimiter.assertAndRecord(CLIENT_IP, NOW);
        }

        assertThatCode(() -> kakaoAuthRateLimiter.assertAndRecord("198.51.100.9", NOW)).doesNotThrowAnyException();
    }

    @Test
    @DisplayName("IP 를 알 수 없는 요청은 한 묶음으로 세어 한도를 비껴가지 못한다")
    void groupsRequestsWithoutIp() {
        for (int requestCount = 0; requestCount < KakaoAuthRateLimiter.PER_MINUTE_LIMIT; requestCount++) {
            kakaoAuthRateLimiter.assertAndRecord(requestCount % 2 == 0 ? null : " ", NOW);
        }

        assertThatThrownBy(() -> kakaoAuthRateLimiter.assertAndRecord(null, NOW))
                .isInstanceOf(UserException.KakaoRateLimitedException.class);
    }
}
