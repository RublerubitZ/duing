package com.duing.global.ai;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 동아리 추천만 따로 켜는 스위치 — 학생이 적은 글이 외부로 나가므로 처리방침 개정이 시행된 뒤에 켠다.
 * 문자열로 받는다 — boolean 이면 값을 비워 둔 것({@code AI_RECOMMENDATION_ENABLED=})만으로 기동이 실패한다.
 */
@ConfigurationProperties(prefix = "ai.recommendation")
public record AiRecommendationProperties(String enabled) {

    public boolean isOn() {
        return "true".equals(enabled);
    }
}
