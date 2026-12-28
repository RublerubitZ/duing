package com.duing.domain.assembly.controller.dto.request;

import com.duing.domain.assembly.entity.AssemblyDonationStatus;
import jakarta.validation.constraints.NotNull;

public record ChangeAssemblyDonationStatusRequest(
        @NotNull(message = "상태는 필수 입력값입니다.") AssemblyDonationStatus status
) {
}
