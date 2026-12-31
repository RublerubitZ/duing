package com.duing.global.kakao;

import com.auth0.jwt.JWT;
import com.auth0.jwt.JWTVerifier;
import com.auth0.jwt.algorithms.Algorithm;
import com.auth0.jwt.exceptions.JWTVerificationException;
import java.time.Duration;
import java.time.Instant;

/**
 * 카카오 연결 증표 — "이 브라우저가 방금 이 카카오 계정으로 인가를 받았다"는 10분짜리 증명. 인증 자격이 아니다.
 *
 * <p>서명 키는 로그인 토큰 키(JWT_SECRET)와 달라야 한다. 로그인 토큰 검증은 서명만 보므로, 같은 키를 쓰면 이 증표가
 * 회원 id = 카카오 회원번호인 로그인 토큰으로 읽힌다(KakaoLoginConfig 가 같은 값을 막는다).
 * 상태 없이 검증한다 — 연결에는 비밀번호가 따로 필요하고 같은 쌍의 재연결은 멱등이라 10분 안의 재사용으로 얻는 것이 없다.
 */
public class KakaoLinkTicketProvider {

    private static final Duration TICKET_LIFETIME = Duration.ofMinutes(10);
    private static final String AUDIENCE = "kakao-link";

    private final Algorithm algorithm;
    private final JWTVerifier verifier;

    public KakaoLinkTicketProvider(byte[] secret) {
        this.algorithm = Algorithm.HMAC256(secret);
        this.verifier = JWT.require(algorithm)
                .withAudience(AUDIENCE)
                .withClaimPresence("exp")
                .withClaimPresence("sub")
                .build();
    }

    public String create(String kakaoUserId) {
        return JWT.create()
                .withSubject(kakaoUserId)
                .withAudience(AUDIENCE)
                .withExpiresAt(Instant.now().plus(TICKET_LIFETIME))
                .sign(algorithm);
    }

    public String parseKakaoUserId(String linkTicket) {
        try {
            return verifier.verify(linkTicket).getSubject();
        } catch (JWTVerificationException invalidTicket) {
            throw new KakaoException.LinkTicketInvalidException();
        } catch (RuntimeException unexpectedFailure) {
            // java-jwt 는 깨진 헤더(JSON null 등)에서 검증 예외가 아닌 런타임 예외를 던진다(JwtTokenProvider.parse 와 같은 처리).
            throw new KakaoException.LinkTicketInvalidException();
        }
    }
}
