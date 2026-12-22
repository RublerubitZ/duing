package com.duing.domain.user.service;

import com.duing.domain.user.exception.PhoneVerificationException;
import com.duing.global.ratelimit.ClientIpKeys;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.concurrent.ConcurrentHashMap;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Component;
import org.springframework.util.StringUtils;

/**
 * Octomo 실호출 보호 장치 — in-memory, 단일 인스턴스 전제 (spec §6·11).
 *
 * <p>① 세션(token)당 최소 간격 — 실호출 누적 횟수에 따라 넓어지는 백오프 사다리: 처음 5콜은 2.5초
 * (프론트 3초 폴링보다 약간 짧아 정상 폴링은 통과), 8콜까지 4.5초, 이후 7.5초. 문자 수신은 대부분
 * 초반에 확인되므로 후반 간격을 넓혀 방치 세션·[지금 확인] 연타·다중 탭이 Octomo 콜로 증폭되는 것을
 * 막는다(토큰당 정상상태 분당 최대 8콜 — 워밍업 첫 1분은 빠른 티어가 겹쳐 일시적으로 ~13콜).
 * 재발급은 새 토큰이라 사다리가 처음부터 다시 시작된다 — 새 코드 직후는
 * 빠른 확인이 맞다. 쿼터로 거절된 폴링도 기록을 지워({@link #forgetPoll}) 처음부터 다시 시작한다 — 늘어나는
 * 실호출은 ②·③ 이 막는다(벤더 429 는 쿼터를 돌려주므로 세션 토큰 창이 막는다). ② 전역 일일 상한(기본 1,000콜, {@code MO_DAILY_CALL_LIMIT} 로 조절): 폭주·루프
 * 버그로부터 벤더 쿼터(Free 월 1만 콜)를 보호하는 안전판 — 초과 시 503 이며 80% 도달 시 하루 1회
 * 조기 경보(ERROR→Sentry)를 남겨 당일 소진을 예측할 시간을 준다. <b>피크(모집 시즌) 상향은 반드시
 * 벤더 플랜(월 쿼터) 상향과 세트</b> — 상한만 올리면 월 쿼터를 며칠에 태워 월말까지 전면 장애가 된다.
 *
 * <p>③ 클라이언트 IP 별 하루 몫(전역 상한의 1/{@value #PER_IP_SHARE_DIVISOR}, 최소 1 — 기본 1,000 이면 200, 상한을 올리면
 * 몫도 오른다): 발급·상태조회는 익명으로 부를 수 있어, 몫이 없으면 요청자 한 명이 전역 상한을 혼자 써 그날 모든 사용자의
 * 인증을 막을 수 있었다. 한 IP(IPv6 는 /64 — {@link ClientIpKeys})가 몫을 다 써도 나머지는 다른 사용자에게 남는다. 몫을
 * 넘기면 QR 발급은 텍스트 안내로 강등되고 상태조회는 503({@code SMS_POLL_NETWORK_QUOTA_EXCEEDED}, 다른 네트워크로 바꿔
 * 달라는 안내)이다 — 전역 소진을 먼저 판정하므로 전역이 다 차면 기존 503 이 앞선다. 몫 거절은 어떤 카운트도 올리지 않는다.
 * 키가 몫에 닿는 순간 로그를 한 번 남긴다(그날 첫 키는 ERROR→Sentry, 이후 키는 WARN, IP 는 대역만) — 벤더 실패로 반환된 뒤
 * 다시 몫에 닿으면 WARN 이 다시 남을 수 있다(벤더 장애 중의 드문 경우라 수용한다). IP 별 카운트의 합은
 * 늘 전역 카운트와 같아 하루 키 수는 전역 상한 이하로 묶인다. 대가는 공유 IP(교내 NAT 등)의 하루 인증 인원 상한이다 — 그
 * 네트워크 사용자는 모바일 데이터 등으로 넘어가야 한다. <b>api 에 AAAA 레코드를 더하거나 IPv6 로 443 을 열면</b> /48 을 가진
 * 요청자가 /64 마다 몫을 얻으므로 상위 접두 창을 먼저 검토한다(지금은 IPv4 만 받는다).
 *
 * <p>벤더 호출이 실패하면 호출부가 {@link #releaseDailyQuota} 로 쿼터를 반환한다 — Octomo 장애가
 * 하루 예산을 태워 복구 후에도 503 이 지속되는 자기 소진을 막는다. 실패 콜도 사다리 단계는 전진한다
 * (장애 중 조회 빈도를 낮추는 방향이라 안전). 벤더 429 만 예외로 간격 기록을 지운다 — 한도 안내를 유지하기
 * 위해서고, 빈도는 세션 토큰 창({@link PhoneVerificationRateLimiter})이 막는다. 간격 기록은 토큰 키공간이 무한해
 * 임계 초과 시 오래된 엔트리를 지연 정리한다(무한 누적 방지). 멀티 인스턴스 대응(Redis)은 백로그다 (spec §11.1).
 */
@Slf4j
@Component
public class MoPollThrottle {

    static final Duration MIN_POLL_INTERVAL = Duration.ofMillis(2500);
    static final Duration MID_POLL_INTERVAL = Duration.ofMillis(4500);
    static final Duration SLOW_POLL_INTERVAL = Duration.ofMillis(7500);
    /** 백오프 사다리 경계 — 실호출 5콜까지 2.5초, 8콜까지 4.5초, 이후 7.5초. 프론트 폴링(3s→5s→8s)과 정렬. */
    static final int FAST_TIER_CALL_LIMIT = 5;
    static final int MID_TIER_CALL_LIMIT = 8;
    /** 간격 엔트리 지연 정리 임계 — PENDING 세션은 최대 5분이라 10분 지난 엔트리는 확실히 무의미하다. */
    static final int TOKEN_SWEEP_THRESHOLD = 10_000;
    static final Duration TOKEN_ENTRY_RETENTION = Duration.ofMinutes(10);
    /** 한 클라이언트 IP 의 하루 몫 = 전역 일일 상한 / 이 값(최소 1). 한 요청자가 몫을 다 써도 나머지는 다른 사용자에게 남는다. */
    static final int PER_IP_SHARE_DIVISOR = 5;
    // clientIp 를 못 얻은 요청이 키 없음으로 몫을 우회하지 못하도록 한 몫에 모은다.
    private static final String UNKNOWN_CLIENT_IP = "unknown";
    // 80% 경보·전역 소진 로그와 겹치는 낱말을 쓰지 않는다 — 대역과 몫 값만 싣는다.
    private static final String IP_SHARE_REACHED_LOG =
            "Octomo 호출이 한 네트워크(대역 {})의 하루 몫({}건)에 도달했다 — 자정까지 이 네트워크의 상태조회는 네트워크 변경 안내(503)로, QR 은 텍스트 안내로 바뀐다.";

    private static final String VENDOR_REJECTED_LOG = "Octomo 수신 조회 거절 — 상태조회를 503 으로 안내한다. reason={}";

    /** 토큰당 폴링 창 — 마지막 실호출 시각과 누적 실호출 수(백오프 단계 판정용). */
    private record PollWindow(LocalDateTime lastPolledAt, int grantedCallCount) {}

    private final ConcurrentHashMap<String, PollWindow> pollWindowByToken = new ConcurrentHashMap<>();
    private final int dailyCallLimit;
    private final int dailyCallWarningThreshold;
    private final int perIpDailyCallLimit;
    // IP 키별 오늘 예약 수 — 모든 접근이 synchronized 메서드 안이다. 0 이 되면 키를 지워 합이 늘 dailyCallCount 와 같다.
    private final HashMap<String, Integer> dailyCallCountByIp = new HashMap<>();
    private LocalDate quotaDate;
    private int dailyCallCount;
    private boolean quotaWarningLogged;
    private boolean quotaExhaustionLogged;
    private boolean ipShareErrorLogged;
    private boolean vendorRejectionLogged;

    public MoPollThrottle(@Value("${mo.daily-call-limit:1000}") int dailyCallLimit) {
        this.dailyCallLimit = dailyCallLimit;
        this.dailyCallWarningThreshold = dailyCallLimit * 8 / 10;
        this.perIpDailyCallLimit = Math.max(1, dailyCallLimit / PER_IP_SHARE_DIVISOR);
    }

    /**
     * 세션당 최소 간격(백오프 사다리)을 검사하고, 허용이면 이번 시각·누적 횟수를 기록한다. compute
     * 콜백이라 검사+기록이 원자적이다. 성공 시에만 {@link #reserveDailyQuota} 를 호출하는 것이 계약이다 —
     * 스로틀에 걸린 폴링이 일일 쿼터를 소비하면 안 된다.
     */
    public boolean tryAcquire(String token, LocalDateTime now) {
        sweepStaleTokenEntries(now);
        boolean[] acquired = {false};
        pollWindowByToken.compute(token, (key, pollWindow) -> {
            if (pollWindow == null) {
                acquired[0] = true;
                return new PollWindow(now, 1);
            }
            Duration requiredInterval = minIntervalFor(pollWindow.grantedCallCount());
            if (!now.isBefore(pollWindow.lastPolledAt().plus(requiredInterval))) {
                acquired[0] = true;
                return new PollWindow(now, pollWindow.grantedCallCount() + 1);
            }
            return pollWindow;
        });
        return acquired[0];
    }

    /**
     * {@link #tryAcquire} 로 남긴 간격 기록을 지운다 — 쿼터 거절(자체 상한·벤더 429)로 수신 여부를 확인하지 못한
     * 폴링용이다. 남겨 두면 바로 다음 조회가 간격에 걸려 503 대신 200 PENDING 을 받아, 화면의 한도 안내가 사라진다.
     * 사다리도 처음부터 다시 시작하지만 성공한 실호출 수는 {@link #reserveDailyQuota} 가 계속 막는다.
     */
    public void forgetPoll(String token) {
        pollWindowByToken.remove(token);
    }

    private static Duration minIntervalFor(int grantedCallCount) {
        if (grantedCallCount < FAST_TIER_CALL_LIMIT) {
            return MIN_POLL_INTERVAL;
        }
        if (grantedCallCount < MID_TIER_CALL_LIMIT) {
            return MID_POLL_INTERVAL;
        }
        return SLOW_POLL_INTERVAL;
    }

    /**
     * 전역 일일 쿼터와 그 클라이언트 IP 의 하루 몫을 함께 예약한다 — 날짜 롤오버·검사·증가가 하나의 임계구역이라
     * 자정 경계나 같은 IP 의 동시 유입에도 하루 예산과 몫을 넘지 않는다 (호출 빈도가 낮은 경로라 락 경합은 무시 가능).
     * 전역 소진을 먼저 판정하고(기존 503), 그다음 IP 몫을 본다 — 몫 초과는 하위 예외
     * ({@link PhoneVerificationException.SmsPollNetworkQuotaExceededException})라 QR 경로의 강등 catch 를 그대로 타고,
     * 어떤 카운트도 올리지 않는다. 날짜는 호출부가 주입한 시각(운영은 seoulClock=KST) 기준으로 전진만 한다 — 늦게
     * 도착한 전날 요청은 현재 카운터를 소비한다 (과대 계상이 안전한 방향).
     * 계약: 폴링(exists) 경로는 {@link #tryAcquire} 통과 후에만 호출한다 (간격 미통과 폴링이 쿼터를
     * 소비하지 않도록). QR 발급 경로는 세션 간격 개념이 없어 직접 예약한다 — 어느 쪽이든 실제 Octomo
     * 콜 1건 = 예약 1건이 계약이고, 반환은 예약과 같은 clientIp 로 한다.
     */
    public synchronized void reserveDailyQuota(String clientIp, LocalDateTime now) {
        String ipKey = StringUtils.hasText(clientIp) ? ClientIpKeys.normalize(clientIp) : UNKNOWN_CLIENT_IP;
        LocalDate requestDate = now.toLocalDate();
        if (quotaDate == null || quotaDate.isBefore(requestDate)) {
            quotaDate = requestDate;
            dailyCallCount = 0;
            quotaWarningLogged = false;
            quotaExhaustionLogged = false;
            dailyCallCountByIp.clear();
            ipShareErrorLogged = false;
            vendorRejectionLogged = false;
        }
        if (dailyCallCount >= dailyCallLimit) {
            if (!quotaExhaustionLogged) {
                quotaExhaustionLogged = true;
                // ERROR 는 Sentry 이벤트가 된다 — 소진 시 하루 1회만 경보한다 (스팸 방지).
                log.error("Octomo 일일 호출 상한({}건) 소진 — 인증 상태조회가 503 으로 제한된다. Pro 플랜 전환을 검토하라.",
                        dailyCallLimit);
            }
            throw new PhoneVerificationException.SmsPollQuotaExceededException();
        }
        int ipCallCount = dailyCallCountByIp.getOrDefault(ipKey, 0);
        if (ipCallCount >= perIpDailyCallLimit) {
            // 거절은 세지도 남기지도 않는다 — 몫에 닿은 순간 이미 한 번 남겼다.
            throw new PhoneVerificationException.SmsPollNetworkQuotaExceededException();
        }
        dailyCallCount++;
        dailyCallCountByIp.put(ipKey, ipCallCount + 1);
        if (!quotaWarningLogged && dailyCallCount >= dailyCallWarningThreshold) {
            quotaWarningLogged = true;
            // 소진 전 조기 경보(하루 1회) — 당일 소진이 예상되면 대응(MO_DAILY_CALL_LIMIT 상향)을 판단할
            // 시간을 준다. 상향은 벤더 플랜(월 쿼터) 여유 확인이 선행돼야 한다.
            log.error("Octomo 일일 호출이 상한({}건)의 80% 에 도달했다 — 당일 소진이 예상되면 벤더 플랜 여유를 확인하고 MO_DAILY_CALL_LIMIT 상향을 검토하라.",
                    dailyCallLimit);
        }
        if (ipCallCount + 1 == perIpDailyCallLimit) {
            // ERROR(Sentry 이벤트)는 그날 첫 키만, 이후 키는 WARN. WARN 도 Sentry 브레드크럼이 되므로 IP 는 대역만 싣는다.
            // 반환으로 내려갔다가 다시 닿으면 한 번 더 남는다 — 벤더 장애 중의 드문 경우라 수용한다.
            if (!ipShareErrorLogged) {
                ipShareErrorLogged = true;
                log.error(IP_SHARE_REACHED_LOG, ClientIpKeys.maskForLog(ipKey), perIpDailyCallLimit);
            } else {
                log.warn(IP_SHARE_REACHED_LOG, ClientIpKeys.maskForLog(ipKey), perIpDailyCallLimit);
            }
        }
    }

    /**
     * 예약한 쿼터 1건을 반환한다 — 벤더 호출 실패 시 호출부가 보상한다. 장애가 반복돼도 하루 예산이
     * 소진되지 않아, 벤더 복구 후 정상 인증이 그날 내내 503 으로 막히는 자기 소진을 방지한다
     * (구 이메일 인증 리미터의 releaseGlobalQuota 에서 온 패턴). 예약과 같은 날짜이고 그 IP 에 예약이 남아 있을 때만
     * 전역과 그 IP 몫을 함께 1 내린다 — 예약한 clientIp 로 반환해야 하고, 예약이 없는 IP 로 반환하면 아무것도 내려가지 않는다.
     * 그래서 IP 별 카운트의 합은 늘 전역 카운트와 같다.
     */
    public synchronized void releaseDailyQuota(String clientIp, LocalDateTime now) {
        String ipKey = StringUtils.hasText(clientIp) ? ClientIpKeys.normalize(clientIp) : UNKNOWN_CLIENT_IP;
        if (quotaDate != null && quotaDate.equals(now.toLocalDate()) && dailyCallCountByIp.containsKey(ipKey)) {
            dailyCallCount--;
            // 1 에서 내리면 null 을 돌려 키를 지운다.
            dailyCallCountByIp.computeIfPresent(ipKey, (key, ipCallCount) -> ipCallCount > 1 ? ipCallCount - 1 : null);
        }
    }

    /**
     * 벤더 429 거절을 남긴다 — 월 한도가 끝나면 조회마다 거절되므로 ERROR(Sentry 이벤트)는 하루 첫 건만, 이후는 WARN 이다.
     * 날짜는 {@link #reserveDailyQuota} 가 넘긴다 — 429 는 예약한 뒤에만 온다.
     */
    public synchronized void logVendorRejection(String reason) {
        if (vendorRejectionLogged) {
            log.warn(VENDOR_REJECTED_LOG, reason);
            return;
        }
        vendorRejectionLogged = true;
        log.error(VENDOR_REJECTED_LOG, reason);
    }

    /**
     * 간격 엔트리 지연 정리 — 토큰은 무한 생성 가능하므로(발급 permitAll) 임계 초과 시에만 O(n) 청소한다.
     * removeIf 는 ConcurrentHashMap 에서 동시성 안전(weakly consistent)하다.
     */
    private void sweepStaleTokenEntries(LocalDateTime now) {
        if (pollWindowByToken.size() > TOKEN_SWEEP_THRESHOLD) {
            LocalDateTime cutoff = now.minus(TOKEN_ENTRY_RETENTION);
            pollWindowByToken.entrySet().removeIf(entry -> entry.getValue().lastPolledAt().isBefore(cutoff));
        }
    }

    /** 운영 모니터링용 일일 사용량 스냅샷 — 자체 집계(벤더 월 쿼터가 아니다). */
    public record DailyUsage(int usedCalls, int dailyLimit) {}

    /**
     * 오늘(호출부가 주입한 시각 기준) 예약된 Octomo 실호출 수와 자체 일일 상한을 읽는다 — Slack 운영 알림의
     * "Octomo 호출(자체 집계)" 줄. 읽기는 롤오버를 수행하지 않고(다음 {@link #reserveDailyQuota} 가 한다)
     * 카운터 날짜가 조회일보다 과거면 0 으로 읽는다 — 자정 직후 전날 수치가 오늘 것처럼 보이지 않게.
     */
    public synchronized DailyUsage dailyUsage(LocalDateTime now) {
        boolean counterIsCurrent = quotaDate != null && !quotaDate.isBefore(now.toLocalDate());
        return new DailyUsage(counterIsCurrent ? dailyCallCount : 0, dailyCallLimit);
    }

    /** 테스트 전용 — 오늘 소비된 일일 쿼터 수. 프로덕션 호출 금지. */
    public synchronized int consumedDailyCalls() {
        return dailyCallCount;
    }

    /** 테스트 전용 — 현재 추적 중인 토큰 간격 엔트리 수. */
    int trackedTokenCount() {
        return pollWindowByToken.size();
    }

    /** 테스트 전용 — 간격 기록·일일 카운터·IP 몫 초기화. 프로덕션 호출 금지. */
    public synchronized void reset() {
        pollWindowByToken.clear();
        quotaDate = null;
        dailyCallCount = 0;
        quotaWarningLogged = false;
        quotaExhaustionLogged = false;
        dailyCallCountByIp.clear();
        ipShareErrorLogged = false;
        vendorRejectionLogged = false;
    }
}
