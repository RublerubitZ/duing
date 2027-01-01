package com.duing.domain.club.recommendation.service.dto.command;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

/** 동아리에서 더 바라는 것. "둘 다 좋아요" 는 null 이다. */
@Getter
@RequiredArgsConstructor
public enum RecommendationGoal {

    FRIENDS("새 친구"),
    SKILL("실력");

    private final String label;
}
