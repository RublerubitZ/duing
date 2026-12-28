package com.duing.domain.assembly.service.dto.query;

import java.time.Instant;
import java.time.LocalDateTime;

public record AssemblyQuorumHistoryQuery(Long id, int current, Integer target, String changedByName,
                                         LocalDateTime changedAt) {

    public AssemblyQuorumHistoryQuery(Long id, int current, Integer target, String changedByName, Instant changedAt) {
        this(id, current, target, changedByName, AssemblyTimes.toKst(changedAt));
    }
}
