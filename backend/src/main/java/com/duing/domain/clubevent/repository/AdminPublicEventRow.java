package com.duing.domain.clubevent.repository;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.clubevent.entity.ClubEvent;

public record AdminPublicEventRow(ClubEvent event, String clubName, ClubStatus clubStatus) {}
