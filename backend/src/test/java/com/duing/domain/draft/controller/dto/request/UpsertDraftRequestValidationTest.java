package com.duing.domain.draft.controller.dto.request;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.domain.draft.controller.dto.request.UpsertDraftRequest.DraftAnswerPayload;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import java.util.ArrayList;
import java.util.List;
import java.util.stream.IntStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class UpsertDraftRequestValidationTest {

    private final Validator validator = Validation.buildDefaultValidatorFactory().getValidator();

    @Test
    @DisplayName("임시저장 답변 값이 300자를 초과(301자)하면 캐스케이드 검증에서 거부된다")
    void draftValueExceedingMaxLengthIsRejected() {
        UpsertDraftRequest request = new UpsertDraftRequest(
                List.of(new DraftAnswerPayload("1", "가".repeat(301), null)));
        assertThat(validator.validate(request)).anyMatch(violation ->
                violation.getMessage().equals("답변은 300자 이하여야 합니다."));
    }

    @Test
    @DisplayName("임시저장 답변이 50개를 초과하면 Bean Validation 에서 거부된다")
    void tooManyDraftAnswersIsRejected() {
        List<DraftAnswerPayload> answers = IntStream.rangeClosed(1, 51)
                .mapToObj(index -> new DraftAnswerPayload(String.valueOf(index), "값" + index, null))
                .toList();
        UpsertDraftRequest request = new UpsertDraftRequest(answers);
        assertThat(validator.validate(request)).anyMatch(violation ->
                violation.getMessage().contains("최대 50개"));
    }

    @Test
    @DisplayName("50개 이하의 정상 길이 임시저장 답변(정확히 300자 경계값 포함)은 통과한다")
    void validDraftAnswersPass() {
        UpsertDraftRequest request = new UpsertDraftRequest(List.of(
                new DraftAnswerPayload("1", "정상 값", null),
                new DraftAnswerPayload("2", "가".repeat(300), null)));
        assertThat(validator.validate(request)).isEmpty();
    }

    @Test
    @DisplayName("values 의 선택지 개수가 20개를 초과하면 Bean Validation 에서 거부된다")
    void tooManyValuesIsRejected() {
        List<String> values = IntStream.rangeClosed(1, 21).mapToObj(index -> "선택지" + index).toList();
        UpsertDraftRequest request = new UpsertDraftRequest(
                List.of(new DraftAnswerPayload("1", null, values)));
        assertThat(validator.validate(request)).anyMatch(violation ->
                violation.getMessage().contains("최대 20개"));
    }

    @Test
    @DisplayName("임시저장 답변 항목이 null 이면 Bean Validation 에서 거부된다")
    void nullDraftAnswerElementIsRejected() {
        // 컨테이너 @Size 도 원소 @Valid 캐스케이드도 null 원소를 통과시키므로 원소 @NotNull 이 유일한 방어선이다.
        List<DraftAnswerPayload> answersWithNullElement = new ArrayList<>();
        answersWithNullElement.add(null);
        UpsertDraftRequest request = new UpsertDraftRequest(answersWithNullElement);
        assertThat(validator.validate(request)).anyMatch(violation ->
                violation.getMessage().contains("임시저장 답변 항목은 null 일 수 없습니다."));
    }

    @Test
    @DisplayName("values 원소가 300자를 초과(301자)하면 캐스케이드 검증에서 거부된다")
    void valuesElementExceedingMaxLengthIsRejected() {
        UpsertDraftRequest request = new UpsertDraftRequest(
                List.of(new DraftAnswerPayload("1", null, List.of("가".repeat(301)))));
        assertThat(validator.validate(request)).anyMatch(violation ->
                violation.getMessage().equals("답변은 300자 이하여야 합니다."));
    }

    @Test
    @DisplayName("values 원소가 정확히 300자(경계값)면 통과한다")
    void valuesElementAtMaxLengthPasses() {
        UpsertDraftRequest request = new UpsertDraftRequest(
                List.of(new DraftAnswerPayload("1", null, List.of("가".repeat(300)))));
        assertThat(validator.validate(request)).isEmpty();
    }
}
