package com.duing.domain.fee.service.dto.query;

import com.duing.domain.fee.entity.FeeStatus;
import java.time.LocalDate;

public record BillSearchQuery(
        String billingPeriod, FeeStatus status, Long userId, LocalDate from, LocalDate to, boolean unpaidOnly
) {

    public BillSearchQuery(String billingPeriod, FeeStatus status, Long userId) {
        this(billingPeriod, status, userId, null, null, false);
    }
}
