package com.duing.domain.club.recommendation.service;

import com.duing.global.ai.AiCallException;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;

/** 추천 요청 하나의 마감 — 모델을 여러 번 불러도, 다른 요청을 기다려도 이 시각을 넘기지 않는다. */
record CallDeadline(Clock clock, Instant endsAt) {

    /** 연결 제한 3초에 응답을 기다릴 1초를 더한 값. 이보다 적게 남았으면 부르지 않는다. */
    private static final Duration SHORTEST_CALL = Duration.ofSeconds(4);

    static CallDeadline after(Clock clock, Duration duration) {
        return new CallDeadline(clock, clock.instant().plus(duration));
    }

    Duration remainingUpTo(Duration limit) {
        return remainingUpTo(limit, SHORTEST_CALL);
    }

    /** 답이 오래 걸리는 호출은 {@code shortestCall} 을 더 길게 준다 — 그보다 적게 남았으면 부르지 않는다. */
    Duration remainingUpTo(Duration limit, Duration shortestCall) {
        Duration remaining = Duration.between(clock.instant(), endsAt);
        if (remaining.compareTo(shortestCall) < 0) {
            throw new AiCallException(AiCallException.Reason.NOT_EXECUTED);
        }
        return remaining.compareTo(limit) < 0 ? remaining : limit;
    }
}
