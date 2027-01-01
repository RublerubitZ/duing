package com.duing.global.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * AI 설정(모집 초안·동아리 추천 공용) — 값은 환경변수로만 주입한다. 검증은 AiConfig 가 하고, 틀리면 기동을 막지 않고 기능만 끈다.
 * 모델·상한은 0원 보장 계산의 근거라 설정이 아니라 코드 상수다(WorkersAiTextClient·AiFeature).
 */
@ConfigurationProperties(prefix = "ai")
public record AiProperties(
        String provider,
        String accountId,
        String apiToken
) {
}
