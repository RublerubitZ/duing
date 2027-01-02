package com.duing.domain.clubevent.entity;

import com.duing.domain.club.entity.ClubStatus;
import java.time.LocalDateTime;

/** 총동연 목록의 행사 상태 — 한 행사에 하나이고 위에서부터 먼저 맞는 것이다. 목록 필터({@code ClubEventRepositoryImpl})와 같은 순서를 지킨다. */
public enum AdminPublicEventStatus {
    HIDDEN,
    CLUB_INACTIVE,
    ENDED,
    PUBLIC;

    public static AdminPublicEventStatus of(ClubEvent event, ClubStatus clubStatus, LocalDateTime now) {
        if (event.getPublicHiddenAt() != null) return HIDDEN;
        if (clubStatus != ClubStatus.ACTIVE) return CLUB_INACTIVE;
        return event.getEndAt().isBefore(now) ? ENDED : PUBLIC;
    }
}
