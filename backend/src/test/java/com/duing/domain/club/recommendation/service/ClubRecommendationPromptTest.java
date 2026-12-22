package com.duing.domain.club.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.domain.club.recommendation.exception.ClubRecommendationException;
import com.duing.domain.club.recommendation.service.dto.command.ClubInterest;
import com.duing.domain.club.recommendation.service.dto.command.CreateClubRecommendationCommand.Choices;
import com.duing.domain.club.recommendation.service.dto.command.RecommendationExperience;
import com.duing.domain.club.recommendation.service.dto.command.RecommendationGoal;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Set;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class ClubRecommendationPromptTest {

    @Test
    @DisplayName("고른 답은 실험과 같은 문장이 되고, 고르지 않은 항목은 적지 않는다")
    void sentenceOfChoices() {
        assertThat(ClubRecommendationPrompt.sentenceOf(new Choices(
                List.of(ClubInterest.BOOK_DISCUSSION, ClubInterest.SOCIAL_HOBBY), RecommendationGoal.FRIENDS,
                RecommendationExperience.BEGINNER, Set.of(ClubInterest.VOLUNTEER, ClubInterest.SPORTS))))
                .isEqualTo("관심 있는 활동: 책·토론(독서, 글쓰기, 토론), 친목·취미(친목, 취미, 함께 놀기). "
                        + "얻고 싶은 것: 새 친구. 경험: 처음이에요. 피하고 싶은 것: 운동, 봉사");
        assertThat(ClubRecommendationPrompt.sentenceOf(new Choices(List.of(ClubInterest.SPORTS), null, null, Set.of())))
                .isEqualTo("관심 있는 활동: 운동(운동, 스포츠, 경기)");
    }

    @ParameterizedTest
    @CsvSource({
            "밤에 별 보러 가고 싶어요, 밤에 별 보러 가고 싶어요",
            "010-1234-5678 로 연락 주세요, 로 연락 주세요",
            "@star.club 처럼 별 보기, 처럼 별 보기",
            "저는 20261234 별이 좋아요, 저는  별이 좋아요",
            "2026년 3월부터 하고 싶어요, 2026년 3월부터 하고 싶어요",
            "축구, 축구",
    })
    @DisplayName("적은 문장에서 연락처·계정·학번만 지운다")
    void removesPersonalInformation(String wish, String expected) {
        assertThat(ClubRecommendationPrompt.sentenceOf(wish)).isEqualTo(expected);
    }

    @ParameterizedTest
    @ValueSource(strings = {"가", "010-1234-5678", "@star_club 요", "20261234"})
    @DisplayName("지운 뒤 두 글자가 안 되면 400 이다")
    void tooShortAfterRemoval(String wish) {
        assertThatThrownBy(() -> ClubRecommendationPrompt.sentenceOf(wish))
                .isInstanceOf(ClubRecommendationException.WishTooShortException.class);
    }

    @Test
    @DisplayName("두 목록에 이어진 번호를 붙이고 이름·분류·소개 앞부분만 싣는다")
    void numbersBothLists() {
        ClubCandidates candidates = new ClubCandidates(
                List.of(ClubProfiles.profile(71L, "별무리", "별을 봐요"), ClubProfiles.profile(72L, "산들", "산에 가요")),
                List.of(ClubProfiles.profile(73L, "글밭", "글을 써요")));

        assertThat(new ClubRecommendationPrompt(new ObjectMapper()).userMessage("별 보고 싶어요", candidates)).isEqualTo(
                "{\"student\":\"별 보고 싶어요\","
                        + "\"open\":[{\"no\":1,\"name\":\"별무리\",\"category\":\"취미\",\"intro\":\"별무리. 취미. 별을 봐요\"},"
                        + "{\"no\":2,\"name\":\"산들\",\"category\":\"취미\",\"intro\":\"산들. 취미. 산에 가요\"}],"
                        + "\"closed\":[{\"no\":3,\"name\":\"글밭\",\"category\":\"취미\",\"intro\":\"글밭. 취미. 글을 써요\"}]}");
    }
}
