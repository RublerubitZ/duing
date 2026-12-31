package com.duing.domain.user.service.dto.command;

public record LinkKakaoCommand(Long userId, String linkTicket, String currentPassword) {
}
