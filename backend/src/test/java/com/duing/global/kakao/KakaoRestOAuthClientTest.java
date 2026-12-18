package com.duing.global.kakao;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.content;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withServerError;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import java.net.SocketTimeoutException;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.web.client.RestClient;

class KakaoRestOAuthClientTest {

    private static final String AUTHORIZATION_CODE = "authorization-code-from-kakao";
    private static final String TOKEN_JSON = """
            {"token_type":"bearer","access_token":"kakao-access-token","expires_in":21599,
             "refresh_token":"kakao-refresh-token","refresh_token_expires_in":5183999,"scope":"profile_nickname"}""";

    // 테스트 전용 더미 값 — 실 시크릿 아님.
    private final KakaoProperties kakaoProperties = new KakaoProperties(
            "kakao", "test-rest-api-key", "test-client-secret",
            "http://localhost:3000/login/kakao/callback", "unused-in-this-test");

    private MockRestServiceServer kakaoServer;
    private KakaoRestOAuthClient kakaoRestOAuthClient;

    @BeforeEach
    void setUp() {
        RestClient.Builder restClientBuilder = RestClient.builder();
        kakaoServer = MockRestServiceServer.bindTo(restClientBuilder).build();
        kakaoRestOAuthClient = new KakaoRestOAuthClient(restClientBuilder.build(), kakaoProperties);
    }

    @Test
    @DisplayName("인가 코드를 토큰으로 바꾸고 그 토큰으로 회원번호와 닉네임을 읽는다")
    void exchangesCodeThenReadsMemberNumberAndNickname() {
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.TOKEN_URI))
                .andExpect(method(HttpMethod.POST))
                .andExpect(content().formDataContains(Map.of(
                        "grant_type", "authorization_code",
                        "client_id", "test-rest-api-key",
                        "client_secret", "test-client-secret",
                        "redirect_uri", "http://localhost:3000/login/kakao/callback",
                        "code", AUTHORIZATION_CODE)))
                .andRespond(withSuccess(TOKEN_JSON, MediaType.APPLICATION_JSON));
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.USER_URI))
                .andExpect(method(HttpMethod.GET))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer kakao-access-token"))
                .andRespond(withSuccess("""
                        {"id":3141592653,"connected_at":"2026-12-18T01:00:00Z",
                         "kakao_account":{"profile_nickname_needs_agreement":false,"profile":{"nickname":"홍길동"}}}""",
                        MediaType.APPLICATION_JSON));

        KakaoAccount kakaoAccount = kakaoRestOAuthClient.fetchAccount(AUTHORIZATION_CODE);

        assertThat(kakaoAccount).isEqualTo(new KakaoAccount("3141592653", "홍길동"));
        kakaoServer.verify();
    }

    @Test
    @DisplayName("닉네임 동의를 받지 못해 프로필이 없어도 회원번호만으로 계정을 돌려준다")
    void returnsAccountWithoutNicknameWhenProfileMissing() {
        expectTokenSuccess();
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.USER_URI))
                .andRespond(withSuccess("""
                        {"id":3141592653,"kakao_account":{"profile_nickname_needs_agreement":true}}""",
                        MediaType.APPLICATION_JSON));

        assertThat(kakaoRestOAuthClient.fetchAccount(AUTHORIZATION_CODE))
                .isEqualTo(new KakaoAccount("3141592653", null));
    }

    @Test
    @DisplayName("닉네임이 빈 문자열이면 없는 것으로 본다")
    void treatsBlankNicknameAsMissing() {
        expectTokenSuccess();
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.USER_URI))
                .andRespond(withSuccess("""
                        {"id":3141592653,"kakao_account":{"profile":{"nickname":"  "}}}""",
                        MediaType.APPLICATION_JSON));

        assertThat(kakaoRestOAuthClient.fetchAccount(AUTHORIZATION_CODE).nickname()).isNull();
    }

    @Test
    @DisplayName("틀렸거나 이미 쓴 인가 코드는 인증 실패로 구분한다")
    void mapsUnknownAuthorizationCodeToAuthFailed() {
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.TOKEN_URI))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON).body("""
                        {"error":"invalid_grant","error_description":"authorization code not found for code=abc",
                         "error_code":"KOE320"}"""));

        assertThatThrownBy(() -> kakaoRestOAuthClient.fetchAccount(AUTHORIZATION_CODE))
                .isInstanceOf(KakaoException.AuthFailedException.class);
    }

    @Test
    @DisplayName("돌아올 주소 불일치처럼 설정이 틀린 거절은 사용자 탓이 아니라 제공자 장애로 본다")
    void mapsMisconfigurationToProviderUnavailable() {
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.TOKEN_URI))
                .andRespond(withStatus(HttpStatus.BAD_REQUEST).contentType(MediaType.APPLICATION_JSON).body("""
                        {"error":"invalid_grant","error_description":"Redirect URI mismatch.","error_code":"KOE303"}"""));

        assertThatThrownBy(() -> kakaoRestOAuthClient.fetchAccount(AUTHORIZATION_CODE))
                .isInstanceOf(KakaoException.ProviderUnavailableException.class);
    }

    @Test
    @DisplayName("카카오 토큰 서버가 5xx 를 내면 제공자 장애다")
    void mapsTokenServerErrorToProviderUnavailable() {
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.TOKEN_URI)).andRespond(withServerError());

        assertThatThrownBy(() -> kakaoRestOAuthClient.fetchAccount(AUTHORIZATION_CODE))
                .isInstanceOf(KakaoException.ProviderUnavailableException.class);
    }

    @Test
    @DisplayName("카카오 토큰 서버가 제때 응답하지 않으면 제공자 장애다")
    void mapsTokenTimeoutToProviderUnavailable() {
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.TOKEN_URI))
                .andRespond(withException(new SocketTimeoutException("Read timed out")));

        assertThatThrownBy(() -> kakaoRestOAuthClient.fetchAccount(AUTHORIZATION_CODE))
                .isInstanceOf(KakaoException.ProviderUnavailableException.class);
    }

    @Test
    @DisplayName("회원 정보 조회가 실패하면 제공자 장애다")
    void mapsUserInfoFailureToProviderUnavailable() {
        expectTokenSuccess();
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.USER_URI))
                .andRespond(withStatus(HttpStatus.UNAUTHORIZED));

        assertThatThrownBy(() -> kakaoRestOAuthClient.fetchAccount(AUTHORIZATION_CODE))
                .isInstanceOf(KakaoException.ProviderUnavailableException.class);
    }

    @Test
    @DisplayName("회원번호가 없는 응답은 제공자 장애다")
    void mapsMissingMemberNumberToProviderUnavailable() {
        expectTokenSuccess();
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.USER_URI))
                .andRespond(withSuccess("{}", MediaType.APPLICATION_JSON));

        assertThatThrownBy(() -> kakaoRestOAuthClient.fetchAccount(AUTHORIZATION_CODE))
                .isInstanceOf(KakaoException.ProviderUnavailableException.class);
    }

    private void expectTokenSuccess() {
        kakaoServer.expect(requestTo(KakaoRestOAuthClient.TOKEN_URI))
                .andRespond(withSuccess(TOKEN_JSON, MediaType.APPLICATION_JSON));
    }
}
