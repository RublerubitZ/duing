package com.duing.domain.notification.event;

import java.util.List;

/** 연체 전이 크론 한 번에 OVERDUE 로 바뀐 청구 전체. */
public record FeeBillsOverdueEvent(List<OverdueBill> overdueBills) {

    public record OverdueBill(Long billId, Long userId, String billingPeriod) {}
}
