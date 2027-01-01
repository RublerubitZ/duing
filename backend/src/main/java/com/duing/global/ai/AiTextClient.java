package com.duing.global.ai;

/** 글 생성 모델 호출. 결과는 모델이 쓴 글 그대로라 호출부가 해석·검증한다. */
public interface AiTextClient {

    /** 꺼져 있으면 false — 호출부는 횟수를 예약하기 전에 확인한다. */
    boolean isEnabled();

    /** 모델이 쓴 글을 돌려준다. 실패하면 {@link AiDraftException}. */
    String complete(String systemPrompt, String userPrompt);
}
