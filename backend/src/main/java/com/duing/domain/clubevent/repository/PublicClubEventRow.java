package com.duing.domain.clubevent.repository;

import java.time.LocalDateTime;

/** 로그인 없이 보는 공개 행사 한 건. 작성자·내린 사유처럼 밖에 보이면 안 되는 값은 담지 않는다. */
public record PublicClubEventRow(Long eventId, Long clubId, String clubName, String clubLogoUrl,
                                 String clubLogoThumbnailUrl, String title, String description,
                                 LocalDateTime startAt, LocalDateTime endAt, String location,
                                 String posterImageUrl, String linkUrl) {}
