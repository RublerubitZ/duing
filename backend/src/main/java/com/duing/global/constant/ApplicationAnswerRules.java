package com.duing.global.constant;

/**
 * 지원서 답변의 공통 규칙 — 답변 값 하나의 길이 상한.
 *
 * <p>제출({@code SubmitApplicationRequest} 의 legacy {@code answers}·{@code answerItems[].values})과
 * 임시저장({@code UpsertDraftRequest} 의 legacy {@code value}·{@code values})이 같은 값을 쓴다.
 * application 쪽에 두면 draft 가 application 을 import 해 순환이 생기므로 여기 둔다.
 * 프론트 {@code /apply} 의 {@code TEXT_ANSWER_MAX_LENGTH} 와 같은 값이어야 한다.
 */
public final class ApplicationAnswerRules {

    public static final int TEXT_MAX_LENGTH = 300;

    public static final String TEXT_MAX_LENGTH_MESSAGE = "답변은 " + TEXT_MAX_LENGTH + "자 이하여야 합니다.";

    private ApplicationAnswerRules() {
        // 상수 모음 — 인스턴스화 금지
    }
}
