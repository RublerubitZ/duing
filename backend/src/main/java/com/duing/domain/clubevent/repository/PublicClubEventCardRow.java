package com.duing.domain.clubevent.repository;

import java.time.LocalDateTime;

/** 공개 행사 목록용 한 건 — 카드에 쓰지 않는 설명·링크는 읽지 않는다. 상세는 {@link PublicClubEventRow}. */
public record PublicClubEventCardRow(Long eventId, Long clubId, String clubName, String clubLogoUrl,
                                     String clubLogoThumbnailUrl, String title,
                                     LocalDateTime startAt, LocalDateTime endAt, String location,
                                     String posterImageUrl) {}
