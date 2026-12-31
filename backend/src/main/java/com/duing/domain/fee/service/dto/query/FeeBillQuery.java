package com.duing.domain.fee.service.dto.query;

import com.duing.domain.fee.entity.FeeBill;
import com.duing.domain.fee.entity.FeeStatus;
import com.duing.domain.user.entity.User;
import java.time.LocalDate;

public record FeeBillQuery(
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
        FeeStatus displayStatus,
        Long paidAmount,
        Long remainingAmount,
        String memberName,
        String memberStudentId,
        boolean formerMember
) {
    /** 부원 정보가 필요 없는 조회(내 회비)용 — 이름·학번은 null, formerMember 는 false 다. */
    public static FeeBillQuery from(FeeBill bill, long paidAmount, LocalDate today) {
        return from(bill, paidAmount, today, null, false);
    }

    /**
     * paidAmount 는 ACTIVE 납부 합계, today 는 seoulClock 기준 오늘 — displayStatus(표기 축) 파생에 쓴다.
     * billedUser 는 청구 대상자이고, 계정을 탈퇴했으면 null 이다.
     */
    public static FeeBillQuery from(
            FeeBill bill, long paidAmount, LocalDate today, User billedUser, boolean formerMember) {
        return new FeeBillQuery(
                bill.getId(),
                bill.getClubId(),
                bill.getUserId(),
                bill.getFeePolicyId(),
                bill.getAmount(),
                bill.getBillingPeriod(),
                bill.getBillingStartDate(),
                bill.getBillingEndDate(),
                bill.getDueDate(),
                bill.getStatus(),
                FeeStatus.resolveDisplay(bill.getStatus(), bill.getAmount(), bill.getDueDate(), paidAmount, today),
                paidAmount,
                bill.remainingAfter(paidAmount),
                billedUser != null ? billedUser.getName() : null,
                billedUser != null ? billedUser.getStudentId() : null,
                formerMember);
    }
}
