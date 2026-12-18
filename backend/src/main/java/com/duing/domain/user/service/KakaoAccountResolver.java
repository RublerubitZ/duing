package com.duing.domain.user.service;

import com.duing.global.kakao.KakaoAccount;
import com.duing.global.kakao.KakaoOAuthClient;
import java.time.Clock;
import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;

/**
 * 인가 코드로 카카오 계정을 확인한다 — 요청 제한을 먼저 세고 카카오를 부른다.
 *
 * <p>트랜잭션을 열지 않는다. 컨트롤러가 이 확인을 끝낸 뒤 서비스(트랜잭션)에 결과를 넘겨,
 * 카카오가 느릴 때 DB 연결을 쥐고 있지 않게 한다.
 */
@Component
@RequiredArgsConstructor
public class KakaoAccountResolver {

    private final KakaoAuthRateLimiter kakaoAuthRateLimiter;
    private final KakaoOAuthClient kakaoOAuthClient;
    private final Clock clock;

    public KakaoAccount resolve(String authorizationCode, String clientIp) {
        kakaoAuthRateLimiter.assertAndRecord(clientIp, LocalDateTime.now(clock));
        return kakaoOAuthClient.fetchAccount(authorizationCode);
    }
}
