package com.duing.domain.club.recommendation.controller;

import com.duing.domain.club.recommendation.api.ClubRecommendationApi;
import com.duing.domain.club.recommendation.controller.dto.request.CreateClubRecommendationRequest;
import com.duing.domain.club.recommendation.controller.dto.response.ClubRecommendationResponse;
import com.duing.domain.club.recommendation.service.ClubRecommendationService;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import jakarta.validation.Valid;
import lombok.RequiredArgsConstructor;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.RequestBody;
import org.springframework.web.bind.annotation.RequestMapping;
import org.springframework.web.bind.annotation.RestController;

@RestController
@RequestMapping("/api/v1")
@RequiredArgsConstructor
public class ClubRecommendationController implements ClubRecommendationApi {

    private final ClubRecommendationService clubRecommendationService;

    @Override
    public ResponseEntity<ApiResponse<ClubRecommendationResponse>> recommendClubs(
            @Valid @RequestBody CreateClubRecommendationRequest createClubRecommendationRequest,
            @AuthenticationPrincipal UserPrincipal currentUser
    ) {
        return ResponseEntity.ok(ApiResponse.success(ClubRecommendationResponse.from(
                clubRecommendationService.recommend(createClubRecommendationRequest.toCommand(currentUser.id())))));
    }
}
