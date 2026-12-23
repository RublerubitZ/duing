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

    @ParameterizedTest
    @ValueSource(strings = {"기독교 동아리 찾아요", "교회 다니는 친구를 만나고 싶어요", "성경 공부 모임", "불교 동아리 있나요",
            "성당 사람들과 봉사하고 싶어요", "종교 없는 사람도 되나요", "저는 무교예요", "CCC에 들어가고 싶어요", "ivf 어때요", "Bible study",
            "주말에 절에 가고 싶어요", "미사 드리고 밥 먹는 모임", "선교 활동", "목사님 말씀 듣기"})
    @DisplayName("종교를 드러낼 수 있는 문장은 보내지 않는다")
    void refusesReligiousWish(String wish) {
        assertThatThrownBy(() -> ClubRecommendationPrompt.sentenceOf(wish))
                .isInstanceOf(ClubRecommendationException.ReligiousWishException.class);
    }

    @ParameterizedTest
    @ValueSource(strings = {"학교회관에서 모이는 곳", "대학교회계 공부", "여성경영 모임", "실무교육 받고 싶어요", "우선교육부터 받을래요",
            "경기도로 여행 가요", "춤추기도 하고 노래도 해요", "미사일 모형 만들기", "이번 계절에 등산", "정부부처 취업 준비",
            "버스 타고 여행", "환자 돕는 봉사"})
    @DisplayName("종교 낱말이 다른 말에 우연히 들어 있으면 그대로 보낸다")
    void keepsWishWithAccidentalMatch(String wish) {
        assertThat(ClubRecommendationPrompt.sentenceOf(wish)).isEqualTo(wish);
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
