package com.duing.domain.club.recommendation.controller.dto.request;

import com.duing.domain.club.recommendation.service.dto.command.ClubInterest;
import com.duing.domain.club.recommendation.service.dto.command.CreateClubRecommendationCommand;
import com.duing.domain.club.recommendation.service.dto.command.RecommendationExperience;
import com.duing.domain.club.recommendation.service.dto.command.RecommendationGoal;
import jakarta.validation.Valid;
import jakarta.validation.constraints.AssertTrue;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** 고른 답(choices)과 적은 문장(wish) 가운데 하나만 보낸다. */
public record CreateClubRecommendationRequest(
        @Valid Choices choices,
        @Size(min = 1, max = 50, message = "하고 싶은 것을 50자 이하로 적어 주세요.") String wish
) {

    public CreateClubRecommendationRequest {
        wish = wish == null ? null : wish.strip();
    }

    @AssertTrue(message = "고른 답과 적은 문장 가운데 하나만 보내 주세요.")
    public boolean isExactlyOneGiven() {
        return (choices == null) != (wish == null);
    }

    public CreateClubRecommendationCommand toCommand(Long requesterId) {
        return new CreateClubRecommendationCommand(requesterId, choices == null ? null
                : new CreateClubRecommendationCommand.Choices(
                        choices.interests(), choices.goal(), choices.experience(), choices.avoids()), wish);
    }

    public record Choices(
            @NotNull(message = "활동을 골라 주세요.")
            @Size(min = 1, max = 3, message = "활동은 1~3개를 골라 주세요.")
            List<@NotNull(message = "활동을 골라 주세요.") ClubInterest> interests,
            RecommendationGoal goal,
            RecommendationExperience experience,
            Set<@NotNull(message = "피할 활동을 골라 주세요.") ClubInterest> avoids
    ) {
        private static final Set<ClubInterest> AVOIDABLE = Set.of(ClubInterest.SPORTS, ClubInterest.VOLUNTEER);

        public Choices {
            avoids = avoids == null ? Set.of() : avoids;
        }

        @AssertTrue(message = "같은 활동을 두 번 고를 수 없습니다.")
        public boolean isInterestsDistinct() {
            return interests == null || new HashSet<>(interests).size() == interests.size();
        }

        @AssertTrue(message = "피할 활동은 고르지 않은 운동·봉사만 보낼 수 있습니다.")
        public boolean isAvoidsAllowed() {
            return avoids.stream().allMatch(avoid -> avoid == null || AVOIDABLE.contains(avoid))
                    && (interests == null || avoids.stream().noneMatch(interests::contains));
        }
    }
}
