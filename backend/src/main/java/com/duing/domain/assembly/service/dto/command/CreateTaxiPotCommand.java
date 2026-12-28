package com.duing.domain.assembly.service.dto.command;

import java.time.LocalDateTime;

public record CreateTaxiPotCommand(
        String origin, String destination, LocalDateTime departAt, String openChatUrl, String note) {
}
