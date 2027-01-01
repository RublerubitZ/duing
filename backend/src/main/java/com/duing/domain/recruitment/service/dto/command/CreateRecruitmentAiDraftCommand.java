package com.duing.domain.recruitment.service.dto.command;

import com.duing.domain.recruitment.entity.TargetRole;

public record CreateRecruitmentAiDraftCommand(
        Long clubId,
        Long requesterId,
        TargetRole targetRole,
        boolean useInterview,
        String memo
) {
}
