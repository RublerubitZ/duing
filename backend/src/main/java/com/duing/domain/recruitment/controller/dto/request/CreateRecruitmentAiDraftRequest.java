package com.duing.domain.recruitment.controller.dto.request;

import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.service.dto.command.CreateRecruitmentAiDraftCommand;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

public record CreateRecruitmentAiDraftRequest(
        @NotNull(message = "모집 대상은 필수 입력값입니다.")
        TargetRole targetRole,

        @NotNull(message = "면접 진행 여부는 필수 입력값입니다.")
        Boolean useInterview,

        @Size(max = 300, message = "강조할 점은 300자 이하여야 합니다.")
        String memo
) {
    public CreateRecruitmentAiDraftCommand toCommand(Long clubId, Long requesterId) {
        return new CreateRecruitmentAiDraftCommand(clubId, requesterId, targetRole, useInterview, memo);
    }
}
