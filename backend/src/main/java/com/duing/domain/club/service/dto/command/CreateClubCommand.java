package com.duing.domain.club.service.dto.command;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.user.entity.College;

/** tagline 은 학생 등록 신청 경로만 채운다 — 총동연 '새 동아리 등록'은 null 을 넘긴다. */
public record CreateClubCommand(
        String name,
        ClubCategory category,
        String division,
        String description,
        String logoUrl,
        Long leaderId,
        boolean centralClub,
        College college,
        String department,
        String tagline
) {}
