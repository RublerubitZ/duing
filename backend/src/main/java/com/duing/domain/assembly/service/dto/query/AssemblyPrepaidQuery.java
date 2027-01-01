package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyPrepaid;
import java.time.LocalDateTime;

public record AssemblyPrepaidQuery(Long id, String store, String item, int totalQuantity, int remainingQuantity,
                                   String usageGuide, boolean visible, LocalDateTime updatedAt) {

    public static AssemblyPrepaidQuery from(AssemblyPrepaid prepaid) {
        return new AssemblyPrepaidQuery(prepaid.getId(), prepaid.getStore(), prepaid.getItem(), prepaid.getTotalQuantity(),
                prepaid.getRemainingQuantity(), prepaid.getUsageGuide(), prepaid.isVisible(),
                AssemblyTimes.toKst(prepaid.getUpdatedAt()));
    }
}
