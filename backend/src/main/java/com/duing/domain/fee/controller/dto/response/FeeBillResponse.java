package com.duing.domain.fee.controller.dto.response;

import com.duing.domain.fee.entity.FeeStatus;
import com.duing.domain.fee.service.dto.query.FeeBillQuery;
import java.time.LocalDate;

public record FeeBillResponse(
        Long id,
        Long clubId,
        Long userId,
        Long feePolicyId,
        Long amount,
        String billingPeriod,
        LocalDate billingStartDate,
        LocalDate billingEndDate,
        LocalDate dueDate,
        FeeStatus status,
        // 표기 축 — 조회 시점 기준 파생. status 는 저장 원본(레코드 보존용).
        FeeStatus displayStatus,
        Long paidAmount,
        Long remainingAmount,
        // 계정을 탈퇴한 사람이면 이름·학번 둘 다 null.
        String memberName,
        String memberStudentId,
        // 지금 이 동아리 부원이 아니면 true.
        boolean formerMember
) {
    public static FeeBillResponse from(FeeBillQuery query) {
        return new FeeBillResponse(
                query.id(),
                query.clubId(),
                query.userId(),
                query.feePolicyId(),
                query.amount(),
                query.billingPeriod(),
                query.billingStartDate(),
                query.billingEndDate(),
                query.dueDate(),
                query.status(),
                query.displayStatus(),
                query.paidAmount(),
                query.remainingAmount(),
                query.memberName(),
                query.memberStudentId(),
                query.formerMember());
    }
}
