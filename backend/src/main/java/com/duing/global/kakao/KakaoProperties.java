package com.duing.global.kakao;

import org.springframework.boot.context.properties.ConfigurationProperties;

/**
 * 카카오 로그인 설정 — 값은 환경변수로만 주입한다. 검증은 KakaoLoginConfig 가 하고,
 * 틀리면 기동을 막지 않고 기능만 끈다(선택 기능이 백엔드 전체를 세우지 않게).
 */
@ConfigurationProperties(prefix = "kakao")
public record KakaoProperties(
        String provider,
        String restApiKey,
        String clientSecret,
        String redirectUri,
        String linkTicketSecret
) {
}
