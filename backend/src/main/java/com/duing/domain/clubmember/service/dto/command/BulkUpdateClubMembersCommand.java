package com.duing.domain.clubmember.service.dto.command;

import java.util.List;

/** generation 은 CHANGE_GENERATION 에서만 쓴다. */
public record BulkUpdateClubMembersCommand(
        Long clubId,
        List<Long> memberIds,
        Long requesterId,
        ClubMemberBulkAction action,
        Integer generation
) {}
