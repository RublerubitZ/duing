package com.duing.domain.fee.service.dto.query;

import java.time.LocalDate;

public record FeeBillSummaryQuery(String billingPeriod, Long feePolicyId, LocalDate from, LocalDate to) {
}
