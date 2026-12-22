package com.duing.global.ai;

import java.time.Clock;
import java.time.LocalDate;
import java.time.ZoneOffset;
import java.util.HashMap;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * AI 호출의 하루 횟수 — in-memory, 단일 인스턴스 전제(재시작하면 0부터 다시 센다).
 *
 * <p>과금을 막는 장치는 이것이 아니라 결제수단 없는 무료 계정이다. 이 상한은 재시작이 없는 하루 안에서 무료 할당
 * (하루 10,000 뉴런)을 넘지 않게 하는 보조 방어다 — 최악 129뉴런 × 60회 = 7,740.
 * 하루의 경계는 Cloudflare 와 같은 UTC 날짜(09:00 KST)다. 주입되는 시계가 서울 시간이라 UTC 로 바꿔 읽는다.
 */
@Component
@RequiredArgsConstructor
public class AiDailyQuota {

    static final int CLUB_DAILY_LIMIT = 3;
    static final int TOTAL_DAILY_LIMIT = 60;

    private final Clock clock;
    private final Map<Long, Integer> countByClub = new HashMap<>();
    private LocalDate quotaDate = LocalDate.MIN;
    private int totalCount;

    /** 예약한 한 번 — 돌려줄 때 날짜를 대조한다. */
    public record Reservation(Long clubId, LocalDate quotaDate) {}

    /** 동아리와 전체 횟수를 함께 판정하고 기록한다(동시 요청이 상한을 넘지 않게 한 임계구역). */
    public synchronized Reservation reserve(Long clubId) {
        LocalDate today = LocalDate.ofInstant(clock.instant(), ZoneOffset.UTC);
        if (today.isAfter(quotaDate)) {
            reset();
            quotaDate = today;
        }
        if (countByClub.getOrDefault(clubId, 0) >= CLUB_DAILY_LIMIT) {
            throw new AiDraftException.ClubLimitException();
        }
        if (totalCount >= TOTAL_DAILY_LIMIT) {
            throw new AiDraftException.QuotaExhaustedException();
        }
        countByClub.merge(clubId, 1, Integer::sum);
        totalCount++;
        return new Reservation(clubId, quotaDate);
    }

    /** 예약한 날짜가 지났으면 버린다 — 새 날짜의 횟수를 깎지 않는다. */
    public synchronized void release(Reservation reservation) {
        if (!reservation.quotaDate().equals(quotaDate)) {
            return;
        }
        countByClub.computeIfPresent(reservation.clubId(), (clubId, count) -> count > 1 ? count - 1 : null);
        totalCount--;
    }

    /** 날짜 전환과 테스트 격리용. */
    public synchronized void reset() {
        countByClub.clear();
        totalCount = 0;
        quotaDate = LocalDate.MIN;
    }
}
