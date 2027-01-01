package com.duing.domain.assembly.controller.dto.request;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RejectAssemblyVerificationRequest(
        @NotBlank(message = "거절 사유는 필수 입력값입니다.")
        @Size(max = 100, message = "거절 사유는 100자 이하여야 합니다.") String reason
) {
}
