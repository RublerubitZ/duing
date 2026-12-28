package com.duing.domain.assembly.controller.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Pattern;
import jakarta.validation.constraints.Size;

public record RecoverAssemblyVerificationRequest(
        @NotBlank(message = "학번은 필수 입력값입니다.")
        @Pattern(regexp = "\\d{8}", message = "학번은 8자리 숫자여야 합니다.") String studentId,
        @NotBlank(message = "복구 코드는 필수 입력값입니다.")
        @Size(max = 30, message = "복구 코드를 확인해 주세요.") String recoveryCode
) {
}
