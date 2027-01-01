package com.duing.domain.club.recommendation.api;

import com.duing.domain.club.recommendation.controller.dto.request.CreateClubRecommendationRequest;
import com.duing.domain.club.recommendation.controller.dto.response.ClubRecommendationResponse;
import com.duing.global.auth.UserPrincipal;
import com.duing.global.response.ApiResponse;
import io.swagger.v3.oas.annotations.Operation;
import io.swagger.v3.oas.annotations.Parameter;
import io.swagger.v3.oas.annotations.tags.Tag;
import jakarta.validation.Valid;
import org.springframework.http.ResponseEntity;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.web.bind.annotation.PostMapping;
import org.springframework.web.bind.annotation.RequestBody;

@Tag(name = "ClubRecommendation", description = "AI 동아리 추천 API")
public interface ClubRecommendationApi {

    @Operation(summary = "AI 동아리 추천",
            description = "고른 답(choices)이나 적은 문장(wish) 가운데 하나로 맞는 동아리를 고른다. 한 사람 하루 3회. "
                    + "모집 중에서 고른 곳이 먼저 온다. 묶음은 club.activeRecruitment.displayStatus 로 나눈다.")
    @PostMapping("/clubs/ai-recommendations")
    ResponseEntity<ApiResponse<ClubRecommendationResponse>> recommendClubs(
            @Valid @RequestBody CreateClubRecommendationRequest createClubRecommendationRequest,
            @Parameter(hidden = true) @AuthenticationPrincipal UserPrincipal currentUser
    );
}
