package com.duing.domain.fee.controller.dto.response;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.fee.service.dto.query.AdminFeeClubRow;
import java.time.Instant;

/**
 * 감사 콘솔 동아리 목록 행(스펙 §7.1).
 *
 * <p>{@code feeUsing}·{@code totalOutstandingAllTime}·{@code lastPaidAt} 은 고른 기간과 무관한 전체 이력으로 정한다.
 *
 * <p>{@code lastPaidAt}·{@code lastTransactionAt} 은 정합 절대시각으로 저장된 컬럼이라 그대로 내보낸다
 * (payment.paid_at·bank_transaction.transaction_at — /TIMEZONE.md 대응표).
 */
public record AdminFeeClubSummaryResponse(
        Long clubId,
        String clubName,
        ClubStatus clubStatus,
        boolean feeUsing,
        long activePolicyCount,
        long memberCount,
        long billCount,
        long totalBilled,
        long totalPaid,
        long outstanding,
        long totalOutstandingAllTime,
        long unpaidMemberCount,
        Instant lastPaidAt,
        Instant lastTransactionAt
) {
    public static AdminFeeClubSummaryResponse from(AdminFeeClubRow clubRow) {
        return new AdminFeeClubSummaryResponse(
                clubRow.clubId(),
                clubRow.clubName(),
                clubRow.clubStatus(),
                clubRow.feeUsing(),
                clubRow.activePolicyCount(),
                clubRow.memberCount(),
                clubRow.billCount(),
                clubRow.totalBilled(),
                clubRow.totalPaid(),
                clubRow.outstanding(),
                clubRow.outstandingAllTime(),
                clubRow.unpaidMemberCount(),
                clubRow.lastPaidAt(),
                clubRow.lastTransactionAt());
    }
}
