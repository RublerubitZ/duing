package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyInfo;
import java.time.LocalDateTime;

public record AssemblySponsorshipQuery(String title, String body, long currentAmount, Long targetAmount,
                                       Integer sponsorCount, LocalDateTime updatedAt) {

    public static AssemblySponsorshipQuery from(AssemblyInfo info) {
        return new AssemblySponsorshipQuery(info.getSponsorTitle(), info.getSponsorBody(), info.getSponsorCurrentAmount(),
                info.getSponsorTargetAmount(), info.getSponsorCount(), AssemblyTimes.toKst(info.getSponsorUpdatedAt()));
    }
}
