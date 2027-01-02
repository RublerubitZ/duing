package com.duing.domain.clubevent.controller.dto.request;

import com.duing.domain.clubevent.service.dto.command.ChangePublicEventHiddenCommand;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;

/** 내릴 때 사유가 비었는지는 조치 기록(ClubPromotionAdminAction#of)이 검사한다 — 되돌릴 때는 없어도 된다. */
public record ChangePublicEventHiddenRequest(
        @NotNull(message = "공개 상태를 선택해 주세요.") Boolean hidden,
        @Size(max = 200, message = "사유는 200자 이하여야 합니다.") String reason
) {
    public ChangePublicEventHiddenCommand toCommand(Long eventId, Long actorUserId) {
        return new ChangePublicEventHiddenCommand(eventId, actorUserId, hidden, reason);
    }
}
