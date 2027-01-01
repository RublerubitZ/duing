package com.duing.domain.fee.service.dto.query;

import com.duing.domain.club.entity.ClubStatus;
import java.time.Instant;

/**
 * 감사 콘솔 동아리 목록 한 행(스펙 §7.1). 집계는 CANCELLED 청구·VOIDED 납부를 제외한다.
 *
 * <p>{@code feeUsing}·{@code outstandingAllTime}·{@code lastPaidAt} 은 고른 기간과 무관한 전체 이력 값이다.
 *
 * <p>{@code lastPaidAt}·{@code lastTransactionAt} 은 정합 절대시각(Instant)이라 응답 경계에서 그대로 내보낸다.
 */
public record AdminFeeClubRow(
        Long clubId, String clubName, ClubStatus clubStatus, boolean feeUsing,
        long activePolicyCount, long memberCount,
        long billCount, long totalBilled, long totalPaid, long outstanding, long outstandingAllTime,
        long unpaidMemberCount, Instant lastPaidAt, Instant lastTransactionAt
) {
}
