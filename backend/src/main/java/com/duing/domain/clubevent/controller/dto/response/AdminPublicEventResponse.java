package com.duing.domain.clubevent.controller.dto.response;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.clubevent.entity.AdminPublicEventStatus;
import com.duing.domain.clubevent.entity.ClubEvent;
import com.duing.domain.clubevent.repository.AdminPublicEventRow;
import java.time.Instant;
import java.time.LocalDateTime;

/** 총동연 '동아리 행사' 목록 한 줄이자 상세 창의 내용. clubActive 가 false 면 운영진에게 알림이 가지 않는다. */
public record AdminPublicEventResponse(
        Long id, Long clubId, String clubName, boolean clubActive,
        String title, String description, LocalDateTime startAt, LocalDateTime endAt, String location,
        String posterImageUrl, String linkUrl,
        AdminPublicEventStatus status, Instant hiddenAt, String hiddenReason
) {
    public static AdminPublicEventResponse of(AdminPublicEventRow row, LocalDateTime now, String latestHideReason) {
        ClubEvent event = row.event();
        return new AdminPublicEventResponse(event.getId(), event.getClubId(), row.clubName(),
                row.clubStatus() == ClubStatus.ACTIVE,
                event.getTitle(), event.getDescription(), event.getStartAt(), event.getEndAt(), event.getLocation(),
                event.getPosterImageUrl(), event.getLinkUrl(),
                AdminPublicEventStatus.of(event, row.clubStatus(), now),
                event.getPublicHiddenAt(), event.getPublicHiddenAt() == null ? null : latestHideReason);
    }
}
