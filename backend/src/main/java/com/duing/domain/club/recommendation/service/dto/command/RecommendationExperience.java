package com.duing.domain.club.recommendation.service.dto.command;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

/** 고른 활동을 해 봤는지. "상관없어요" 는 null 이다. */
@Getter
@RequiredArgsConstructor
public enum RecommendationExperience {

    BEGINNER("처음이에요"),
    EXPERIENCED("해 봤어요");

    private final String label;
}
