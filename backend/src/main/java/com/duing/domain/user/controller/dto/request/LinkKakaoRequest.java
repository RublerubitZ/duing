package com.duing.domain.user.controller.dto.request;

import com.duing.domain.user.service.dto.command.LinkKakaoCommand;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record LinkKakaoRequest(
        @NotBlank(message = "연결 증표는 필수 입력값입니다.")
        @Size(max = 1024, message = "연결 증표가 올바르지 않습니다.")
        String linkTicket,
        @NotBlank(message = "현재 비밀번호는 필수 입력값입니다.")
        String currentPassword
) {
    public LinkKakaoCommand toCommand(Long userId) {
        return new LinkKakaoCommand(userId, linkTicket, currentPassword);
    }
}
