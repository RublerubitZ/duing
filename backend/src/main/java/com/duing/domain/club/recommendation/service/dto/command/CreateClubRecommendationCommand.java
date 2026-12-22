package com.duing.domain.club.recommendation.service.dto.command;

import java.util.List;
import java.util.Set;

/** {@code choices}(카드)와 {@code wish}(직접 적기) 가운데 하나만 있다. */
public record CreateClubRecommendationCommand(Long requesterId, Choices choices, String wish) {

    public record Choices(List<ClubInterest> interests, RecommendationGoal goal, RecommendationExperience experience,
                          Set<ClubInterest> avoids) {}
}
