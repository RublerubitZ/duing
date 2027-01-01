package com.duing.global.ai;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * AI 호출의 하루 횟수 — in-memory, 단일 인스턴스 전제(재시작하면 0부터 다시 센다). 상한은 {@link AiFeature} 에 있고 기능끼리
 * 섞이지 않는다. 이 횟수는 UTC 날짜가 바뀔 때(09:00 KST) 0 으로 돌아간다. 주입되는 시계가 서울 시간이라 UTC 로 바꿔 읽는다.
 * Cloudflare 의 한도가 그 시각에 맞춰 풀린다는 보장은 없다 — 소진한 다음 날 15:18 KST 에도 429 였다(2026-12-23 확인).
 */
@Component
@RequiredArgsConstructor
public class AiDailyQuota {

    private final Clock clock;
    private final Map<AiFeature, Map<Long, Integer>> countByOwner = new EnumMap<>(AiFeature.class);
    private LocalDate quotaDate = LocalDate.MIN;

    /** 예약한 한 번 — 돌려줄 때 날짜를 대조한다. {@code remaining} 은 이 예약 뒤에 남은 몫이다. */
    public record Reservation(AiFeature feature, Long ownerId, LocalDate quotaDate, int remaining) {}

    /** 자기 몫과 전체 횟수를 함께 판정하고 기록한다(동시 요청이 상한을 넘지 않게 한 임계구역). */
    public synchronized Reservation reserve(AiFeature feature, Long ownerId) {
        LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
        if (today.isAfter(quotaDate)) {
            reset();
            quotaDate = today;
        }
        Map<Long, Integer> counts = countByOwner.computeIfAbsent(feature, newFeature -> new HashMap<>());
        if (counts.getOrDefault(ownerId, 0) >= feature.getDailyLimitPerOwner()) {
            throw new AiCallException(AiCallException.Reason.OWNER_LIMIT);
        }
        if (counts.values().stream().mapToInt(Integer::intValue).sum() >= feature.getDailyLimitTotal()) {
            throw new AiCallException(AiCallException.Reason.TOTAL_LIMIT);
        }
        int usedCount = counts.merge(ownerId, 1, Integer::sum);
        return new Reservation(feature, ownerId, quotaDate, feature.getDailyLimitPerOwner() - usedCount);
    }

    /** 예약한 날짜가 지났으면 버린다 — 새 날짜의 횟수를 깎지 않는다. */
    public synchronized void release(Reservation reservation) {
        if (reservation.quotaDate().equals(quotaDate)) {
            countByOwner.get(reservation.feature())
                    .computeIfPresent(reservation.ownerId(), (ownerId, count) -> count > 1 ? count - 1 : null);
        }
    }

    /** 날짜 전환과 테스트 격리용. */
    public synchronized void reset() {
        countByOwner.clear();
        quotaDate = LocalDate.MIN;
    }
}
