package com.duing.global.kakao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import java.nio.charset.StandardCharsets;
import java.time.Instant;
import java.util.Base64;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class KakaoLinkTicketProviderTest {

    // 테스트 전용 더미 값 — 실 시크릿 아님.
    private static final byte[] TICKET_SECRET =
            "ticket-secret-for-test-that-is-long-enough-000".getBytes(StandardCharsets.UTF_8);
    private static final byte[] OTHER_SECRET =
            "another-secret-for-test-that-is-long-enough-00".getBytes(StandardCharsets.UTF_8);
    private static final String KAKAO_USER_ID = "3141592653";

    private final KakaoLinkTicketProvider kakaoLinkTicketProvider = new KakaoLinkTicketProvider(TICKET_SECRET);

    @Test
    @DisplayName("발급한 증표에서 카카오 회원번호를 다시 읽는다")
    void createdTicketCarriesKakaoUserId() {
        String linkTicket = kakaoLinkTicketProvider.create(KAKAO_USER_ID);

        assertThat(kakaoLinkTicketProvider.parseKakaoUserId(linkTicket)).isEqualTo(KAKAO_USER_ID);
    }

    @Test
    @DisplayName("증표는 발급 뒤 10분 동안만 유효하다")
    void ticketExpiresInTenMinutes() {
        Instant issuedAround = Instant.now();

        Instant expiresAt = JWT.decode(kakaoLinkTicketProvider.create(KAKAO_USER_ID)).getExpiresAtAsInstant();

        assertThat(expiresAt).isBetween(issuedAround.plusSeconds(590), issuedAround.plusSeconds(610));
    }

    @Test
    @DisplayName("만료된 증표는 거절한다")
    void rejectsExpiredTicket() {
        String expiredTicket = JWT.create()
                .withSubject(KAKAO_USER_ID)
                .withAudience("kakao-link")
                .withExpiresAt(Instant.now().minusSeconds(60))
                .sign(Algorithm.HMAC256(TICKET_SECRET));

        assertInvalid(expiredTicket);
    }

    @Test
    @DisplayName("다른 키로 서명한 증표는 거절한다")
    void rejectsTicketSignedWithAnotherKey() {
        assertInvalid(new KakaoLinkTicketProvider(OTHER_SECRET).create(KAKAO_USER_ID));
    }

    @Test
    @DisplayName("같은 키로 서명했어도 용도 표시가 없는 토큰은 증표가 아니다")
    void rejectsTokenWithoutAudience() {
        String loginTokenShaped = JWT.create()
                .withSubject("42")
                .withClaim("role", "STUDENT")
                .withExpiresAt(Instant.now().plusSeconds(600))
                .sign(Algorithm.HMAC256(TICKET_SECRET));

        assertInvalid(loginTokenShaped);
    }

    @Test
    @DisplayName("만료 시각이 없는 토큰은 증표가 아니다")
    void rejectsTicketWithoutExpiry() {
        String neverExpiringTicket = JWT.create()
                .withSubject(KAKAO_USER_ID)
                .withAudience("kakao-link")
                .sign(Algorithm.HMAC256(TICKET_SECRET));

        assertInvalid(neverExpiringTicket);
    }

    @Test
    @DisplayName("형식이 깨진 값은 거절한다")
    void rejectsMalformedTicket() {
        assertInvalid("not-a-jwt");
        assertInvalid("");
        // 헤더가 JSON null 이면 java-jwt 가 서명 확인 전에 검증 예외가 아닌 런타임 예외를 던진다.
        Base64.Encoder base64Url = Base64.getUrlEncoder().withoutPadding();
        assertInvalid(base64Url.encodeToString("null".getBytes(StandardCharsets.UTF_8)) + "."
                + base64Url.encodeToString("{}".getBytes(StandardCharsets.UTF_8)) + ".forged-signature");
    }

    private void assertInvalid(String linkTicket) {
        assertThatThrownBy(() -> kakaoLinkTicketProvider.parseKakaoUserId(linkTicket))
                .isInstanceOf(KakaoException.LinkTicketInvalidException.class);
    }
}
