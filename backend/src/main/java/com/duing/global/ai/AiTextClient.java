package com.duing.global.ai;

import java.time.Duration;
import java.util.List;

/** 글 모델 호출. 결과는 모델이 준 그대로라 호출부가 해석·검증한다. 실패하면 {@link AiCallException}. */
public interface AiTextClient {

    /** 꺼져 있으면 false — 호출부는 횟수를 예약하기 전에 확인한다. */
    boolean isEnabled();

    /** 모델이 쓴 글. {@code timeout} 은 연결까지 합친 상한이다. */
    String complete(AiFeature feature, String systemPrompt, String userPrompt, Duration timeout);

    /** 글마다 뜻을 나타내는 벡터 하나를 같은 순서로 돌려준다. */
    List<float[]> embed(AiFeature feature, List<String> texts, Duration timeout);
}
