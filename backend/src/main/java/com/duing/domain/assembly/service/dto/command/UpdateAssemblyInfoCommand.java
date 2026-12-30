package com.duing.domain.assembly.service.dto.command;

import java.time.LocalDateTime;
import java.util.List;

public record UpdateAssemblyInfoCommand(
        String slogan, String message, LocalDateTime startsAt, LocalDateTime entryStartsAt,
        String place, String eligibility, List<String> agenda, String entryGuide) {
}
