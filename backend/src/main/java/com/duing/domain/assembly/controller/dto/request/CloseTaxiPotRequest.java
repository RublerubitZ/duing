package com.duing.domain.assembly.controller.dto.request;

import jakarta.validation.constraints.Size;

public record CloseTaxiPotRequest(
        @Size(max = 100, message = "종료 사유는 100자 이하여야 합니다.") String reason
) {
}
