package com.duing.domain.club.controller.dto.request;

import static org.assertj.core.api.Assertions.assertThat;

import jakarta.validation.ConstraintViolation;
import jakarta.validation.Validation;
import jakarta.validation.Validator;
import jakarta.validation.ValidatorFactory;
import org.junit.jupiter.api.AfterAll;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;

/** 소개글을 저장하는 세 요청이 화면 백스톱(zod)과 같은 HTML 길이 상한·문구로 거절하는지 검증한다. */
class ClubDescriptionLengthValidationTest {

    private static ValidatorFactory factory;
    private static Validator validator;

    @BeforeAll
    static void setUp() {
        factory = Validation.buildDefaultValidatorFactory();
        validator = factory.getValidator();
    }

    @AfterAll
    static void tearDown() {
        factory.close();
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(classes = {UpdateClubRequest.class, AdminUpdateClubRequest.class, CreateClubRequest.class})
    @DisplayName("소개글은 HTML 10,000자까지 받고 10,001자부터 거부한다")
    void limitsDescriptionLength(Class<?> requestType) {
        assertThat(validator.validateValue(requestType, "description", "가".repeat(10_000))).isEmpty();
        assertThat(validator.validateValue(requestType, "description", "가".repeat(10_001)))
                .extracting(ConstraintViolation::getMessage)
                .containsExactly("소개글이 너무 깁니다. 1,500자 이하로 줄여주세요.");
    }

    // 화면(zod)은 JS 문자열 길이로 센다 — 서버가 글자(코드 포인트) 수로 바뀌면 그림 문자가 든 글에서 두 기준이 갈라진다.
    @ParameterizedTest(name = "{0}")
    @ValueSource(classes = {UpdateClubRequest.class, AdminUpdateClubRequest.class, CreateClubRequest.class})
    @DisplayName("그림 문자는 화면과 같이 2자로 세어 5,000개까지 받고 5,001개부터 거부한다")
    void countsEmojiAsTwoLikeTheScreen(Class<?> requestType) {
        assertThat(validator.validateValue(requestType, "description", "😀".repeat(5_000))).isEmpty();
        assertThat(validator.validateValue(requestType, "description", "😀".repeat(5_001))).hasSize(1);
    }

    @ParameterizedTest(name = "{0}")
    @ValueSource(classes = {UpdateClubRequest.class, AdminUpdateClubRequest.class, CreateClubRequest.class})
    @DisplayName("소개글을 보내지 않으면 길이 검증에 걸리지 않는다")
    void acceptsMissingDescription(Class<?> requestType) {
        assertThat(validator.validateValue(requestType, "description", null)).isEmpty();
    }
}
