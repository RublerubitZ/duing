package com.duing.domain.clubevent.controller.dto.response;

import com.duing.domain.clubevent.repository.PublicClubEventCardRow;
import java.time.LocalDateTime;

public record PublicClubEventCardResponse(
        Long id, Long clubId, String clubName, String clubLogoUrl, String clubLogoThumbnailUrl,
        String title, LocalDateTime startAt, LocalDateTime endAt, String location, String posterImageUrl
) {
    public static PublicClubEventCardResponse from(PublicClubEventCardRow row) {
        return new PublicClubEventCardResponse(row.eventId(), row.clubId(), row.clubName(),
                row.clubLogoUrl(), row.clubLogoThumbnailUrl(), row.title(),
                row.startAt(), row.endAt(), row.location(), row.posterImageUrl());
    }
}
