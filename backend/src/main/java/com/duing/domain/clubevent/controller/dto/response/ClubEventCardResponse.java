package com.duing.domain.clubevent.controller.dto.response;

import com.duing.domain.clubevent.entity.ClubEvent;
import com.duing.domain.clubevent.entity.ClubEventPublicStatus;
import java.time.LocalDateTime;

public record ClubEventCardResponse(
        Long id, String title, LocalDateTime startAt, LocalDateTime endAt, String location,
        ClubEventPublicStatus publicStatus
) {
    public static ClubEventCardResponse from(ClubEvent event, boolean managerView) {
        return new ClubEventCardResponse(event.getId(), event.getTitle(),
                event.getStartAt(), event.getEndAt(), event.getLocation(),
                ClubEventPublicStatus.of(event, managerView));
    }
}
