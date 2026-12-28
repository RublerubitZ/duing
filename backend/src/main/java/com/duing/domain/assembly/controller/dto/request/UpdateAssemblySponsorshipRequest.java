package com.duing.domain.assembly.controller.dto.request;

import com.duing.domain.assembly.service.dto.command.UpdateAssemblySponsorshipCommand;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record UpdateAssemblySponsorshipRequest(
        @Size(max = 120, message = "제목은 120자 이하여야 합니다.") String title,
        @Size(max = 3000, message = "내용은 3000자 이하여야 합니다.") String body,
        @NotNull(message = "현재 후원 금액은 필수 입력값입니다.")
        @Min(value = 0, message = "현재 후원 금액은 0 이상이어야 합니다.") Long currentAmount,
        @Min(value = 1, message = "목표 금액은 1 이상이어야 합니다.") Long targetAmount,
        @Min(value = 0, message = "후원자 수는 0 이상이어야 합니다.") Integer sponsorCount
) {
    public UpdateAssemblySponsorshipCommand toCommand() {
        return new UpdateAssemblySponsorshipCommand(title, body, currentAmount, targetAmount, sponsorCount);
    }
}
