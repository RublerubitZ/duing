package com.duing.domain.clubevent.service.dto.command;

public record ChangePublicEventHiddenCommand(Long eventId, Long actorUserId, boolean hidden, String reason) {}
