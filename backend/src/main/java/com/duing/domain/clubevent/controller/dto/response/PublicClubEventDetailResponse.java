package com.duing.domain.clubevent.controller.dto.response;

import com.duing.domain.clubevent.repository.PublicClubEventRow;
import java.time.LocalDateTime;

public record PublicClubEventDetailResponse(
        Long id, Long clubId, String clubName, String clubLogoUrl, String clubLogoThumbnailUrl,
        String title, String description, LocalDateTime startAt, LocalDateTime endAt,
        String location, String posterImageUrl, String linkUrl
) {
    public static PublicClubEventDetailResponse from(PublicClubEventRow row) {
        return new PublicClubEventDetailResponse(row.eventId(), row.clubId(), row.clubName(),
                row.clubLogoUrl(), row.clubLogoThumbnailUrl(), row.title(), row.description(),
                row.startAt(), row.endAt(), row.location(), row.posterImageUrl(), row.linkUrl());
    }
}
