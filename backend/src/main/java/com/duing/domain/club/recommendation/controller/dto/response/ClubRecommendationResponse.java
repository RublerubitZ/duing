package com.duing.domain.club.recommendation.controller.dto.response;

import com.duing.domain.club.controller.dto.response.ClubSummaryResponse;
import com.duing.domain.club.recommendation.service.dto.query.ClubRecommendationQuery;
import java.util.List;

public record ClubRecommendationResponse(List<RecommendedClubResponse> recommendations, int remainingToday) {

    public record RecommendedClubResponse(ClubSummaryResponse club, String quote) {}

    public static ClubRecommendationResponse from(ClubRecommendationQuery source) {
        return new ClubRecommendationResponse(
                source.recommendations().stream()
                        .map(recommended -> new RecommendedClubResponse(
                                ClubSummaryResponse.from(recommended.club()), recommended.quote()))
                        .toList(),
                source.remainingToday());
    }
}
