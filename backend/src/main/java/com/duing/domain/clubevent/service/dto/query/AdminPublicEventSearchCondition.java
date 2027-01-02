package com.duing.domain.clubevent.service.dto.query;

import com.duing.domain.clubevent.entity.AdminPublicEventStatus;

public record AdminPublicEventSearchCondition(AdminPublicEventStatus status, String clubName) {}
