package com.duing.domain.assembly.service;

import com.duing.domain.assembly.exception.AssemblyException;
import com.duing.global.ratelimit.ClientIpKeys;
import com.duing.global.ratelimit.RateLimitMaps;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.ArrayDeque;
import java.util.Deque;
import java.util.concurrent.ConcurrentMap;
import org.springframework.stereotype.Component;

/**
 * 비로그인 총회 API 의 요청 제한 — in-memory, 단일 인스턴스 전제({@code JoinCodeRateLimiter} 와 같은 구조).
 *
 * <p>총회장에서는 여러 학생이 한 IP(교내 Wi-Fi)를 쓰므로 IP 창은 넉넉히 잡는다. 신청은 시간 창도 두어 한 IP 가
 * 대기 상한(100건)을 혼자 채워 다른 학생의 접수를 막지 못하게 한다. 후원은 인증이 없어, 후원했다 취소하기를 되풀이하며
 * 학생들의 오픈채팅 링크를 모으지 못하게 매칭 성공을 시간당으로 좁게 센다. 한 글을 여럿이 함께 눌러 실패한 시도까지 시간 창에
 * 넣으면 같은 IP 의 다른 졸업생이 막히므로, 시도는 분 창으로만 센다(취소는 세지 않는다).
 * 복구는 학번별로도 세어 한 학번의 코드를 여러 IP 로 맞혀 보지 못하게 한다.
 */
@Component
public class AssemblyRateLimiter {

    static final int APPLY_PER_IP = 30;
    // 총회장은 한 IP(교내 Wi-Fi·통신사 공유)에 수백 명이 몰린다 — 낮추면 뒤에 온 학생이 한 시간 막힌다.
    static final int APPLY_PER_IP_HOURLY = 600;
    static final int RECOVER_PER_IP = 60;
    static final int RECOVER_PER_STUDENT = 5;
    static final int TAXI_PER_MEMBER_HOURLY = 15;
    static final int SPONSOR_TRY_PER_CONTACT = 10;
    static final int SPONSOR_TRY_PER_IP = 60;
    static final int SPONSOR_MATCH_PER_CONTACT_HOURLY = 10;
    static final int SPONSOR_MATCH_PER_IP_HOURLY = 60;
    static final int SPONSOR_INTENT_PER_IP_HOURLY = 60;

    private static final Duration MINUTE = Duration.ofMinutes(1);
    private static final Duration HOUR = Duration.ofHours(1);

    private final ConcurrentMap<String, Deque<LocalDateTime>> requestTimes = RateLimitMaps.expiringMap(HOUR);

    public void recordApply(String clientIp, LocalDateTime now) {
        String ipKey = ClientIpKeys.normalize(clientIp);
        assertAndRecord("apply:" + ipKey, APPLY_PER_IP, MINUTE, now);
        assertAndRecord("apply-hourly:" + ipKey, APPLY_PER_IP_HOURLY, HOUR, now);
    }

    public void recordRecover(String clientIp, String studentId, LocalDateTime now) {
        assertAndRecord("recover-ip:" + ClientIpKeys.normalize(clientIp), RECOVER_PER_IP, MINUTE, now);
        assertAndRecord("recover-student:" + studentId, RECOVER_PER_STUDENT, MINUTE, now);
    }

    public void recordTaxiWrite(Long verificationId, LocalDateTime now) {
        assertAndRecord("taxi:" + verificationId, TAXI_PER_MEMBER_HOURLY, HOUR, now);
    }

    public void recordSponsorTry(String clientIp, String contact, LocalDateTime now) {
        assertAndRecord("sponsor-try-contact:" + contact, SPONSOR_TRY_PER_CONTACT, MINUTE, now);
        assertAndRecord("sponsor-try-ip:" + ClientIpKeys.normalize(clientIp), SPONSOR_TRY_PER_IP, MINUTE, now);
    }

    /** 자리를 잡은 뒤 트랜잭션 안에서 부른다 — 한도를 넘으면 매칭이 되돌아가고 링크는 나가지 않는다. */
    public void recordSponsorMatch(String clientIp, String contact, LocalDateTime now) {
        assertAndRecord("sponsor-match-contact:" + contact, SPONSOR_MATCH_PER_CONTACT_HOURLY, HOUR, now);
        assertAndRecord("sponsor-match-ip:" + ClientIpKeys.normalize(clientIp), SPONSOR_MATCH_PER_IP_HOURLY, HOUR, now);
    }

    public void recordSponsorIntent(String clientIp, LocalDateTime now) {
        assertAndRecord("sponsor-intent-ip:" + ClientIpKeys.normalize(clientIp), SPONSOR_INTENT_PER_IP_HOURLY, HOUR, now);
    }

    private void assertAndRecord(String windowKey, int limit, Duration window, LocalDateTime now) {
        LocalDateTime windowStart = now.minus(window);
        requestTimes.compute(windowKey, (key, previous) -> {
            Deque<LocalDateTime> times = previous == null ? new ArrayDeque<>() : previous;
            while (!times.isEmpty() && !times.peekFirst().isAfter(windowStart)) {
                times.pollFirst();
            }
            if (times.size() >= limit) {
                throw new AssemblyException.RateLimitedException();
            }
            times.addLast(now);
            return times;
        });
    }

    /** 테스트 전용. */
    public void reset() {
        requestTimes.clear();
    }
}
