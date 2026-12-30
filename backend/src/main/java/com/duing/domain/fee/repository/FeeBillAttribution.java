package com.duing.domain.fee.repository;

import com.duing.domain.fee.entity.QFeeBill;
import com.querydsl.core.types.dsl.BooleanExpression;
import java.time.LocalDate;

/**
 * 청구를 어느 기간으로 셀지 정하는 귀속일 조건. 귀속일 = 청구 기간 시작일, 단 연 회비(1/1~같은 해 12/31)는 그해 3/1.
 *
 * <p>연 회비를 1/1 로 세면 전년도 2학기에 잡힌다. 청구에는 정책 종류가 없어, 정책을 조인하지 않고 청구 자신의 날짜로만 판정한다.
 * 값이 없으면 null(조건 없음)을 돌려준다. WHERE 와 LEFT JOIN 의 ON 절 양쪽에서 쓰므로 {@code where(...)}·{@code .and(...)} 의 인자로만 넘긴다.
 */
final class FeeBillAttribution {

    private FeeBillAttribution() {
    }

    /** 귀속일 >= from. from 이 null 이면 null. */
    static BooleanExpression onOrAfter(QFeeBill bill, LocalDate from) {
        if (from == null) {
            return null;
        }
        BooleanExpression startsOnOrAfter = bill.billingStartDate.goe(from);
        boolean yearlyStartsBeforeButCounts = from.isAfter(LocalDate.of(from.getYear(), 1, 1))
                && !from.isAfter(yearlyAttributionDate(from.getYear()));
        return yearlyStartsBeforeButCounts
                ? startsOnOrAfter.or(isYearlyBillOf(bill, from.getYear()))
                : startsOnOrAfter;
    }

    /** 귀속일 <= to. to 가 null 이면 null. */
    static BooleanExpression onOrBefore(QFeeBill bill, LocalDate to) {
        if (to == null) {
            return null;
        }
        BooleanExpression startsOnOrBefore = bill.billingStartDate.loe(to);
        return to.isBefore(yearlyAttributionDate(to.getYear()))
                ? startsOnOrBefore.and(isYearlyBillOf(bill, to.getYear()).not())
                : startsOnOrBefore;
    }

    private static LocalDate yearlyAttributionDate(int year) {
        return LocalDate.of(year, 3, 1);
    }

    private static BooleanExpression isYearlyBillOf(QFeeBill bill, int year) {
        return bill.billingStartDate.eq(LocalDate.of(year, 1, 1))
                .and(bill.billingEndDate.eq(LocalDate.of(year, 12, 31)));
    }
}
