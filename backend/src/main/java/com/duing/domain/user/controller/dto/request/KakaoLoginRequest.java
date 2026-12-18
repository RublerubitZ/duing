package com.duing.domain.user.controller.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record KakaoLoginRequest(
        @NotBlank(message = "카카오 인가 코드는 필수 입력값입니다.")
        @Size(max = 512, message = "카카오 인가 코드는 512자 이하여야 합니다.")
        String code,
        Boolean rememberMe
) {
    /** 미지정(null)은 false(세션 쿠키) — 기존 웹 로그인과 같다. */
    public boolean rememberMeOrDefault() {
        return Boolean.TRUE.equals(rememberMe);
    }
}
