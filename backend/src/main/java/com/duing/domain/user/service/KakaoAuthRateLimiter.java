package com.duing.domain.user.service;

import com.duing.domain.user.exception.UserException;
import com.duing.global.ratelimit.ClientIpKeys;
import com.duing.global.ratelimit.RateLimitMaps;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentMap;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * 카카오 로그인·증표 발급의 IP 요청 제한 — in-memory, 단일 인스턴스 전제(ClubViewRateLimiter 와 같은 구조).
 *
 * <p>성공·실패를 가리지 않고 센다 — 요청마다 카카오로 나가는 호출이 생기기 때문이다. 한 사람이 카카오를 다녀오는 데
 * 걸리는 시간을 생각하면 교내 공유 IP 에서도 1분 10회는 넉넉하다. 허용된 요청만 기록한다(거절 미기록 — 메모리 고갈 방지).
 */
@Component
public class KakaoAuthRateLimiter {

    static final int PER_MINUTE_LIMIT = 10;
    private static final Duration WINDOW = Duration.ofMinutes(1);
    // clientIp 를 못 얻은 요청이 키 없음으로 창을 통째로 우회하지 못하도록 한 버킷에 모은다.
    private static final String UNKNOWN_CLIENT_IP = "unknown";

    private final ConcurrentMap<String, Deque<LocalDateTime>> requestTimesByIp = RateLimitMaps.expiringMap(WINDOW);

    /** 창 안 요청 수를 검사하고 허용이면 기록한다. 초과 시 429. compute 콜백이라 검사+기록이 키 단위로 원자적이다. */
    public void assertAndRecord(String clientIp, LocalDateTime now) {
        LocalDateTime windowStart = now.minus(WINDOW);
        String windowKey = StringUtils.hasText(clientIp) ? ClientIpKeys.normalize(clientIp) : UNKNOWN_CLIENT_IP;
        requestTimesByIp.compute(windowKey, (key, requestTimes) -> {
            Deque<LocalDateTime> windowTimes = requestTimes == null ? new ArrayDeque<>() : requestTimes;
            while (!windowTimes.isEmpty() && !windowTimes.peekFirst().isAfter(windowStart)) {
                windowTimes.pollFirst();
            }
            if (windowTimes.size() >= PER_MINUTE_LIMIT) {
                throw new UserException.KakaoRateLimitedException();
            }
            windowTimes.addLast(now);
            return windowTimes;
        });
    }

    /** 테스트 전용 — @SpringBootTest 컨텍스트 공유로 누적된 창을 초기화한다. 프로덕션 호출 금지. */
    public void reset() {
        requestTimesByIp.clear();
    }
}
