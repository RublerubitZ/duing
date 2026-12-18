package com.duing.domain.user.controller.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record KakaoLinkTicketRequest(
        @NotBlank(message = "카카오 인가 코드는 필수 입력값입니다.")
        @Size(max = 512, message = "카카오 인가 코드는 512자 이하여야 합니다.")
        String code
) {
}
