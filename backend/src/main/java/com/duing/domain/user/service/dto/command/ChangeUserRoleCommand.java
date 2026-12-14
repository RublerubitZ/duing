package com.duing.domain.user.service.dto.command;

import com.duing.domain.user.entity.UserRole;

public record ChangeUserRoleCommand(
        Long targetUserId,
        Long actorUserId,
        UserRole role
) {
}
