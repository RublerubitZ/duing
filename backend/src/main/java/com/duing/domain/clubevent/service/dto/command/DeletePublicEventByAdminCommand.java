package com.duing.domain.clubevent.service.dto.command;

public record DeletePublicEventByAdminCommand(Long eventId, Long actorUserId, String reason) {}
