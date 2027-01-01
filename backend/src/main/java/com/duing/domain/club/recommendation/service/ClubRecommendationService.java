package com.duing.domain.club.recommendation.service;

import com.duing.domain.club.recommendation.service.dto.command.CreateClubRecommendationCommand;
import com.duing.domain.club.recommendation.service.dto.query.ClubRecommendationQuery;

public interface ClubRecommendationService {

    ClubRecommendationQuery recommend(CreateClubRecommendationCommand createCommand);
}
