package com.duing.domain.assembly.service.dto.command;

public record RequestAssemblyVerificationCommand(
        String name, String studentId, String photoContentType, byte[] photo, String currentToken, String clientIp) {
}
