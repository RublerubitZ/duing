package com.duing.domain.club.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.global.ai.AiCallException;
import java.time.Duration;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class CallDeadlineTest {

    @Test
    @DisplayName("남은 시간과 그 호출의 상한 가운데 짧은 쪽을 주고, 부를 시간이 안 남았으면 부르지 않은 실패로 끝낸다")
    void givesRemainingTime() {
        MutableClock clock = new MutableClock();
        CallDeadline deadline = CallDeadline.after(clock, Duration.ofSeconds(25));

        assertThat(deadline.remainingUpTo(Duration.ofSeconds(10))).isEqualTo(Duration.ofSeconds(10));
        clock.advance(Duration.ofSeconds(18));
        assertThat(deadline.remainingUpTo(Duration.ofSeconds(10))).isEqualTo(Duration.ofSeconds(7));
        clock.advance(Duration.ofSeconds(3));
        assertThat(deadline.remainingUpTo(Duration.ofSeconds(10))).isEqualTo(Duration.ofSeconds(4));
        clock.advance(Duration.ofMillis(1));
        assertThatThrownBy(() -> deadline.remainingUpTo(Duration.ofSeconds(10)))
                .isInstanceOfSatisfying(AiCallException.class, failure -> assertThat(failure.isRefundable()).isTrue());
    }
}
