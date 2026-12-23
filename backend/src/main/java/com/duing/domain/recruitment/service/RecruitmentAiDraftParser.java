package com.duing.domain.recruitment.service;

import com.duing.domain.recruitment.entity.QuestionType;
import com.duing.domain.recruitment.exception.AiDraftException;
import com.duing.domain.recruitment.service.dto.query.RecruitmentAiDraftQuery;
import com.duing.domain.recruitment.service.dto.query.RecruitmentAiDraftQuery.QuestionDraft;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.List;
import java.util.Optional;
import java.util.stream.Stream;
import java.util.stream.StreamSupport;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * 모델이 쓴 글을 모집 초안으로 읽는다. 모델 출력은 신뢰하지 않는다 — 모집 생성이 거절할 질문은 여기서 버리고,
 * 쓸 것이 남지 않으면 실패다. 로그에는 글을 싣지 않는다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
class RecruitmentAiDraftParser {

    static final int MAX_QUESTION_COUNT = 8;
    private static final int MAX_CONTENT_LENGTH = 2000;
    // 아래 셋은 모집 생성 요청(QuestionItemPayload)의 상한과 같다.
    private static final int MAX_QUESTION_TEXT_LENGTH = 500;
    private static final int MAX_CHOICE_LABEL_LENGTH = 200;
    private static final int MAX_CHOICE_COUNT = 20;
    private static final int MIN_CHOICE_COUNT = 2;

    private final ObjectMapper objectMapper;

    RecruitmentAiDraftQuery parse(String modelOutput) {
        JsonNode draftNode = readJson(modelOutput);
        String content = draftNode.path("content").asText("").strip();
        if (content.isEmpty() || content.length() > MAX_CONTENT_LENGTH) {
            throw unusable("안내문 길이 " + content.length());
        }
        List<QuestionDraft> questionItems = elementsOf(draftNode.path("questionItems"))
                .map(RecruitmentAiDraftParser::toQuestion)
                .flatMap(Optional::stream)
                .limit(MAX_QUESTION_COUNT)
                .toList();
        if (questionItems.isEmpty()) {
            throw unusable("쓸 수 있는 질문 없음");
        }
        return new RecruitmentAiDraftQuery(content, questionItems);
    }

    /** 코드 블록 표시나 앞뒤 설명이 붙어 와도 첫 '{' 부터 마지막 '}' 까지만 읽는다. */
    private JsonNode readJson(String modelOutput) {
        int start = modelOutput.indexOf('{');
        int end = modelOutput.lastIndexOf('}');
        if (start < 0 || end < start) {
            throw unusable("JSON 없음");
        }
        try {
            return objectMapper.readTree(modelOutput.substring(start, end + 1));
        } catch (JsonProcessingException malformedJson) {
            throw unusable("JSON 해석 실패");
        }
    }

    private static Optional<QuestionDraft> toQuestion(JsonNode questionNode) {
        String text = questionNode.path("text").asText("").strip();
        Optional<QuestionType> type = Stream.of(QuestionType.values())
                .filter(questionType -> questionType.name().equals(questionNode.path("type").asText()))
                .findFirst();
        if (type.isEmpty() || text.isEmpty() || text.length() > MAX_QUESTION_TEXT_LENGTH) {
            return Optional.empty();
        }
        boolean required = questionNode.path("required").asBoolean(true);
        if (type.get() == QuestionType.TEXT) {
            return Optional.of(new QuestionDraft(text, QuestionType.TEXT, required, List.of()));
        }
        List<String> choiceLabels = elementsOf(questionNode.path("choices"))
                .map(choiceNode -> choiceNode.path("label").asText("").strip())
                .filter(label -> !label.isEmpty())
                .distinct()
                .toList();
        boolean isUsable = choiceLabels.size() >= MIN_CHOICE_COUNT && choiceLabels.size() <= MAX_CHOICE_COUNT
                && choiceLabels.stream().allMatch(label -> label.length() <= MAX_CHOICE_LABEL_LENGTH);
        return isUsable
                ? Optional.of(new QuestionDraft(text, type.get(), required, choiceLabels))
                : Optional.empty();
    }

    private static Stream<JsonNode> elementsOf(JsonNode arrayNode) {
        return arrayNode.isArray() ? StreamSupport.stream(arrayNode.spliterator(), false) : Stream.empty();
    }

    private static AiDraftException unusable(String reason) {
        log.warn("[AI 초안] 결과를 쓸 수 없음 — {}", reason);
        return new AiDraftException.FailedException();
    }
}
