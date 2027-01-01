package com.duing.domain.club.recommendation.service.dto.query;

import com.duing.domain.club.service.dto.query.ClubSummaryQuery;
import java.util.List;

/** 모집 중에서 고른 곳이 먼저이고, 각각 모델이 고른 순서다. */
public record ClubRecommendationQuery(List<RecommendedClub> recommendations, int remainingToday) {

    /** {@code quote} 는 동아리 글에 그대로 있는 문장이다. 쓸 만한 문장을 얻지 못했으면 null. */
    public record RecommendedClub(ClubSummaryQuery club, String quote) {}
}
