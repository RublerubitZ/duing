package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyInfo;
import java.time.LocalDateTime;

public record AssemblyQuorumQuery(int current, Integer target, LocalDateTime updatedAt) {

    public static AssemblyQuorumQuery from(AssemblyInfo info) {
        return new AssemblyQuorumQuery(info.getQuorumCurrent(), info.getQuorumTarget(),
                AssemblyTimes.toKst(info.getQuorumUpdatedAt()));
    }
}
