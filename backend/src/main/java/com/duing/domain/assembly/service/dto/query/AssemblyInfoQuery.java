package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyInfo;
import java.time.LocalDateTime;
import java.util.List;

public record AssemblyInfoQuery(String slogan, String message, LocalDateTime startsAt, LocalDateTime entryStartsAt,
                                String place, String eligibility, List<String> agenda, String entryGuide) {

    public static AssemblyInfoQuery from(AssemblyInfo info) {
        return new AssemblyInfoQuery(info.getSlogan(), info.getMessage(), info.getStartsAt(), info.getEntryStartsAt(),
                info.getPlace(), info.getEligibility(), info.agendaItems(), info.getEntryGuide());
    }
}
