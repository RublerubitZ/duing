package com.duing.domain.clubevent.controller.dto.request;

import com.duing.domain.clubevent.service.dto.command.DeletePublicEventByAdminCommand;
import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record DeletePublicEventByAdminRequest(
        @NotBlank(message = "사유를 입력해 주세요.")
        @Size(max = 200, message = "사유는 200자 이하여야 합니다.") String reason
) {
    public DeletePublicEventByAdminCommand toCommand(Long eventId, Long actorUserId) {
        return new DeletePublicEventByAdminCommand(eventId, actorUserId, reason);
    }
}
