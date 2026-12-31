package com.duing.domain.clubmember.controller.dto.request;

import com.duing.domain.clubmember.entity.ClubRosterCheckResult;
import com.duing.domain.clubmember.service.dto.command.RecordRosterCheckCommand;
import com.duing.domain.user.profilecheck.entity.Semester;
import jakarta.validation.constraints.Max;
import jakarta.validation.constraints.Min;
import jakarta.validation.constraints.NotNull;

public record RecordRosterCheckRequest(
        @NotNull(message = "학년도는 필수 입력값입니다.")
        Integer semesterYear,

        @NotNull(message = "학기는 필수 입력값입니다.")
        @Min(value = 1, message = "학기는 1 또는 2 여야 합니다.")
        @Max(value = 2, message = "학기는 1 또는 2 여야 합니다.")
        Integer semesterTerm,

        @NotNull(message = "점검 결과는 필수 입력값입니다.")
        ClubRosterCheckResult result
) {
    public RecordRosterCheckCommand toCommand(Long clubId, Long requesterId) {
        return new RecordRosterCheckCommand(clubId, requesterId, new Semester(semesterYear, semesterTerm), result);
    }
}
