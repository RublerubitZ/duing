package com.duing.domain.user.controller.dto.request;

import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.service.dto.command.ChangeUserRoleCommand;
import io.swagger.v3.oas.annotations.media.Schema;
import jakarta.validation.constraints.NotNull;

@Schema(description = "회원 역할 변경 요청")
public record ChangeUserRoleRequest(
        @Schema(description = "바꿀 역할. ADMIN 이면 관리자 지정, STUDENT 면 해제", example = "ADMIN")
        @NotNull(message = "바꿀 역할은 필수입니다.")
        UserRole role
) {
    public ChangeUserRoleCommand toCommand(Long targetUserId, Long actorUserId) {
        return new ChangeUserRoleCommand(targetUserId, actorUserId, role);
    }
}
