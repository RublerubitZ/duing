package com.duing.domain.recruitment.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.domain.recruitment.entity.QuestionType;
import com.duing.domain.recruitment.exception.AiDraftException;
import com.duing.domain.recruitment.service.dto.query.RecruitmentAiDraftQuery;
import com.duing.domain.recruitment.service.dto.query.RecruitmentAiDraftQuery.QuestionDraft;
import com.duing.global.ai.AiFeature;
import com.duing.global.ai.StubAiTextClient;
import com.fasterxml.jackson.core.JsonParser;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.fasterxml.jackson.databind.json.JsonMapper;
import java.time.Duration;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

class RecruitmentAiDraftParserTest {

    private static final String TEXT_QUESTION =
            "{\"text\":\"지원 동기를 알려 주세요.\",\"type\":\"TEXT\",\"required\":true,\"choices\":[]}";

    // 운영 공용 매퍼와 같은 조건(JacksonConfig).
    private final ObjectMapper objectMapper =
            JsonMapper.builder().enable(JsonParser.Feature.STRICT_DUPLICATE_DETECTION).build();
    private final RecruitmentAiDraftParser recruitmentAiDraftParser = new RecruitmentAiDraftParser(objectMapper);

    @Test
    @DisplayName("코드 블록 표시와 설명이 붙어 와도 안내문과 질문을 읽는다")
    void readsJsonInsideCodeFence() {
        RecruitmentAiDraftQuery draftQuery = recruitmentAiDraftParser.parse("""
                초안입니다.
                ```json
                {"content": "  안내문이에요.  ", "questionItems": [
                  {"text": " 가능한 요일 ", "type": "SINGLE_CHOICE", "required": false,
                   "choices": [{"label": " 월 "}, {"label": "월"}, {"label": ""}, {"label": "화"}]}]}
                ```""");

        assertThat(draftQuery).isEqualTo(new RecruitmentAiDraftQuery("안내문이에요.",
                List.of(new QuestionDraft("가능한 요일", QuestionType.SINGLE_CHOICE, false, List.of("월", "화")))));
    }

    @Test
    @DisplayName("필수 여부가 없으면 필수로 보고, 주관식에 딸려 온 선택지는 비운다")
    void fillsRequiredAndClearsTextChoices() {
        assertThat(questionsOf("{\"text\":\"동기\",\"type\":\"TEXT\",\"choices\":[{\"label\":\"가\"}]}"))
                .containsExactly(new QuestionDraft("동기", QuestionType.TEXT, true, List.of()));
    }

    @Test
    @DisplayName("규칙에 어긋난 질문은 그 질문만 버리고 나머지를 쓴다")
    void dropsOnlyInvalidQuestions() {
        assertThat(questionsOf(
                "{\"text\":\"모르는 유형\",\"type\":\"RATING\",\"choices\":[]}",
                "{\"text\":\"\",\"type\":\"TEXT\"}",
                "{\"text\":\"" + "가".repeat(501) + "\",\"type\":\"TEXT\"}",
                "{\"text\":\"선택지 하나\",\"type\":\"SINGLE_CHOICE\",\"choices\":[{\"label\":\"가\"},{\"label\":\"가\"}]}",
                "{\"text\":\"긴 선택지\",\"type\":\"SINGLE_CHOICE\",\"choices\":[{\"label\":\"가\"},{\"label\":\""
                        + "나".repeat(201) + "\"}]}",
                "{\"text\":\"선택지 모양이 다름\",\"type\":\"MULTIPLE_CHOICE\",\"choices\":[\"가\",\"나\"]}",
                "\"문자열 질문\"",
                TEXT_QUESTION))
                .extracting(QuestionDraft::text).containsExactly("지원 동기를 알려 주세요.");
    }

    @Test
    @DisplayName("질문이 많으면 앞에서 8개까지만 쓴다")
    void keepsFirstEightQuestions() {
        String[] questions = IntStream.rangeClosed(1, 10)
                .mapToObj(number -> "{\"text\":\"질문 " + number + "\",\"type\":\"TEXT\"}")
                .toArray(String[]::new);

        assertThat(questionsOf(questions)).hasSize(8).last().extracting(QuestionDraft::text).isEqualTo("질문 8");
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "",
            "초안을 만들 수 없습니다.",
            "} {",
            "{\"content\":\"잘린 응답",
            "{\"content\":\"안내\",\"questionItems\":[}",
            "{\"content\":\"\",\"questionItems\":[" + TEXT_QUESTION + "]}",
            "{\"content\":\"안내\",\"questionItems\":[]}",
            "{\"content\":\"안내\",\"questionItems\":\"없음\"}",
            "{\"content\":\"안내\"}",
            "{\"content\":\"앞\",\"content\":\"뒤\",\"questionItems\":[" + TEXT_QUESTION + "]}",
    })
    @DisplayName("안내문이나 질문을 하나도 얻지 못하면 실패다")
    void unusableOutputFails(String modelOutput) {
        assertThatThrownBy(() -> recruitmentAiDraftParser.parse(modelOutput))
                .isInstanceOf(AiDraftException.FailedException.class);
    }

    @Test
    @DisplayName("안내문은 2,000자까지 쓰고 넘으면 실패다")
    void contentLengthLimit() {
        assertThat(recruitmentAiDraftParser.parse(outputWithContent("가".repeat(2000))).content()).hasSize(2000);
        assertThatThrownBy(() -> recruitmentAiDraftParser.parse(outputWithContent("가".repeat(2001))))
                .isInstanceOf(AiDraftException.FailedException.class);
    }

    @Test
    @DisplayName("로컬 스텁이 돌려주는 글도 초안으로 읽힌다")
    void stubOutputIsReadable() {
        String stubOutput = new StubAiTextClient(new ObjectMapper())
                .complete(AiFeature.RECRUITMENT_DRAFT, "지시문", "동아리 정보", Duration.ofSeconds(1));

        RecruitmentAiDraftQuery draftQuery = recruitmentAiDraftParser.parse(stubOutput);

        assertThat(draftQuery.questionItems()).extracting(QuestionDraft::type)
                .containsExactly(QuestionType.TEXT, QuestionType.MULTIPLE_CHOICE);
    }

    private List<QuestionDraft> questionsOf(String... questions) {
        return recruitmentAiDraftParser.parse("{\"content\":\"안내\",\"questionItems\":["
                + String.join(",", questions) + "]}").questionItems();
    }

    private static String outputWithContent(String content) {
        return "{\"content\":\"" + content + "\",\"questionItems\":[" + TEXT_QUESTION + "]}";
    }
}
