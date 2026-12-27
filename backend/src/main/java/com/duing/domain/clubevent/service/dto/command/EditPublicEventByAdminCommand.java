package com.duing.domain.clubevent.service.dto.command;

import java.time.LocalDateTime;

public record EditPublicEventByAdminCommand(
        Long eventId, Long actorUserId, String title, String description,
        LocalDateTime startAt, LocalDateTime endAt, String location,
        String posterImageUrl, String linkUrl, String reason
) {}
