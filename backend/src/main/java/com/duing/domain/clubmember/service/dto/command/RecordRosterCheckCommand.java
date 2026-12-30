package com.duing.domain.clubmember.service.dto.command;

import com.duing.domain.clubmember.entity.ClubRosterCheckResult;
import com.duing.domain.user.profilecheck.entity.Semester;

public record RecordRosterCheckCommand(
        Long clubId,
        Long requesterId,
        Semester semester,
        ClubRosterCheckResult result
) {
}
