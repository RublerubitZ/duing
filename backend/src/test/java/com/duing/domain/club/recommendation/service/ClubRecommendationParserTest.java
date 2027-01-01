package com.duing.domain.club.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.domain.club.recommendation.service.ClubRecommendationParser.Pick;
import com.duing.global.ai.AiCallException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.stream.LongStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;

class ClubRecommendationParserTest {

    private static final String LONG_SENTENCE = "가나다라마바사아자차".repeat(7);

    private final ClubRecommendationParser clubRecommendationParser = new ClubRecommendationParser(new ObjectMapper());
    /** 번호 1~5 가 모집 중(동아리 101~105), 6~12 가 모집 안 함(201~207). */
    private final ClubCandidates candidates = new ClubCandidates(clubs(101, 105), clubs(201, 207));

    @Test
    @DisplayName("모집 중에서 고른 곳이 먼저 오고 모델이 고른 순서를 지킨다")
    void readsPicksInOrder() {
        assertThat(parse("""
                {"closed":[{"no":7,"quote":"별을 봐요"}],
                 "open":[{"no":3,"quote":"별을 봐요"},{"no":1,"quote":null}]}""")).containsExactly(
                new Pick(103L, "별을 봐요"), new Pick(101L, null), new Pick(202L, "별을 봐요"));
    }

    @Test
    @DisplayName("그 목록에 없는 번호와 이미 나온 동아리는 버린다")
    void dropsUnknownAndRepeatedNumbers() {
        assertThat(parse("""
                {"open":[{"no":6},{"no":0},{"no":-1},{"no":13},{"no":"둘"},{},{"no":2},{"no":2}],
                 "closed":[{"no":5},{"no":13},{"no":6},{"no":6}]}"""))
                .extracting(Pick::clubId).containsExactly(102L, 201L);
    }

    @Test
    @DisplayName("모집 중은 3곳, 모집 안 함은 5곳까지만 쓴다")
    void limitsPicks() {
        assertThat(parse("""
                {"open":[{"no":1},{"no":2},{"no":3},{"no":4}],
                 "closed":[{"no":6},{"no":7},{"no":8},{"no":9},{"no":10},{"no":11}]}"""))
                .extracting(Pick::clubId).containsExactly(101L, 102L, 103L, 201L, 202L, 203L, 204L, 205L);
    }

    @ParameterizedTest
    @CsvSource({
            "별을 봐요, 별을 봐요",
            "' 별을 봐요 ', 별을 봐요",
            "별을 보러 가요,",
            "동아리101,",
            "동아리101. 취미,",
            "동아리101. 취미.,",
            "'',",
    })
    @DisplayName("소개에 그대로 있는 말만 인용하고, 이름과 분류뿐이면 버린다")
    void keepsOnlyVerbatimQuotes(String quote, String expected) {
        assertThat(parse("{\"open\":[{\"no\":1,\"quote\":\"" + quote + "\"}]}"))
                .containsExactly(new Pick(101L, expected));
    }

    @Test
    @DisplayName("60자를 넘는 인용은 60자에서 자르고, 보낸 220자 밖의 글은 인용으로 쓰지 않는다")
    void limitsQuoteLength() {
        ClubCandidates longIntro = new ClubCandidates(
                List.of(ClubProfiles.profile(1L, "별무리", LONG_SENTENCE + " " + "하".repeat(200) + " 끝문장이에요")), List.of());

        assertThat(clubRecommendationParser.parse("{\"open\":[{\"no\":1,\"quote\":\"" + LONG_SENTENCE + "\"}]}", longIntro))
                .containsExactly(new Pick(1L, LONG_SENTENCE.substring(0, 60) + "…"));
        assertThat(clubRecommendationParser.parse("{\"open\":[{\"no\":1,\"quote\":\"끝문장이에요\"}]}", longIntro))
                .containsExactly(new Pick(1L, null));
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"open\":[],\"closed\":[]}", "{\"open\":[]}"})
    @DisplayName("빈 목록은 맞는 곳이 없다는 정상 결과다")
    void emptyIsNormal(String modelOutput) {
        assertThat(parse(modelOutput)).isEmpty();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"open\":[{\"no\":1,\"quote\":\"별을", "맞는 동아리는 별무리예요", "[]", "null", "{}",
            "{\"open\":\"없음\",\"closed\":null}",
    })
    @DisplayName("깨졌거나 도중에 잘렸거나 목록이 없는 출력은 실패다")
    void unusableOutputFails(String modelOutput) {
        assertThatThrownBy(() -> parse(modelOutput)).isInstanceOfSatisfying(AiCallException.class,
                failure -> assertThat(failure.getReason()).isEqualTo(AiCallException.Reason.FAILED));
    }

    private List<Pick> parse(String modelOutput) {
        return clubRecommendationParser.parse(modelOutput, candidates);
    }

    private static List<ClubProfile> clubs(long firstId, long lastId) {
        return LongStream.rangeClosed(firstId, lastId)
                .mapToObj(clubId -> ClubProfiles.profile(clubId, "동아리" + clubId, "별을 봐요. 함께해요")).toList();
    }
}
