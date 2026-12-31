package com.duing.domain.fee.service.dto.query;

import com.duing.domain.club.entity.ClubStatus;

/** 감사 콘솔 동아리 상세 KPI(스펙 §7.3). {@code totalOutstandingAllTime} 은 고른 기간과 무관한 전체 이력의 미수금이다. */
public record AdminFeeClubDetailQuery(
        Long clubId, String clubName, ClubStatus clubStatus,
        long memberCount, long activePolicyCount,
        long billCount, long paidCount, long unpaidCount, long overdueCount, long cancelledCount,
        long totalBilled, long totalPaid, long outstanding, long totalOutstandingAllTime, double collectionRate,
        boolean bankMatchingActive
) {
}
