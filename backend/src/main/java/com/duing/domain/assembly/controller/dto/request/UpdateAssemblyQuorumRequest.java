package com.duing.domain.assembly.controller.dto.request;

import com.duing.domain.assembly.service.dto.command.UpdateAssemblyQuorumCommand;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record UpdateAssemblyQuorumRequest(
        @NotNull(message = "현재 참석 인원은 필수 입력값입니다.")
        @Min(value = 0, message = "현재 참석 인원은 0 이상이어야 합니다.") Integer current,
        @Min(value = 1, message = "목표 정족수는 1 이상이어야 합니다.") Integer target,
        @NotNull(message = "수정 전 참석 인원은 필수 입력값입니다.") Integer expectedCurrent,
        Integer expectedTarget
) {
    public UpdateAssemblyQuorumCommand toCommand(Long adminId) {
        return new UpdateAssemblyQuorumCommand(current, target, expectedCurrent, expectedTarget, adminId);
    }
}
