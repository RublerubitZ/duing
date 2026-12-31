package com.duing.global.kakao;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.MediaType;
import org.springframework.util.LinkedMultiValueMap;
import org.springframework.util.MultiValueMap;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * 카카오 로그인 REST API 어댑터 — 토큰 발급 뒤 회원 정보를 읽는다. 받은 토큰은 저장하지 않고 버린다.
 *
 * <p>로깅 정책: 카카오 오류 본문에는 인가 코드가 섞여 온다("authorization code not found for code=…").
 * 예외 객체와 본문을 로그에 싣지 않고 HTTP 상태와 예외 종류만 남긴다.
 */
@Slf4j
@RequiredArgsConstructor
public class KakaoRestOAuthClient implements KakaoOAuthClient {

    static final String TOKEN_URI = "https://kauth.kakao.com/oauth/token";
    static final String USER_URI = "https://kapi.kakao.com/v2/user/me";
    // 틀렸거나 만료됐거나 이미 쓴 인가 코드. 같은 invalid_grant 라도 돌아올 주소 불일치(KOE303)는 설정 오류라 여기에 넣지 않는다.
    private static final String UNKNOWN_AUTHORIZATION_CODE = "KOE320";

    private final RestClient kakaoRestClient;
    private final KakaoProperties kakaoProperties;

    @JsonIgnoreProperties(ignoreUnknown = true)
    record TokenResponse(@JsonProperty("access_token") String accessToken) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record UserInfoResponse(Long id, @JsonProperty("kakao_account") AccountBody kakaoAccount) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record AccountBody(ProfileBody profile) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record ProfileBody(String nickname) {}

    @Override
    public KakaoAccount fetchAccount(String authorizationCode) {
        return requestAccount(requestAccessToken(authorizationCode));
    }

    private String requestAccessToken(String authorizationCode) {
        MultiValueMap<String, String> tokenForm = new LinkedMultiValueMap<>();
        tokenForm.add("grant_type", "authorization_code");
        tokenForm.add("client_id", kakaoProperties.restApiKey());
        tokenForm.add("client_secret", kakaoProperties.clientSecret());
        tokenForm.add("redirect_uri", kakaoProperties.redirectUri());
        tokenForm.add("code", authorizationCode);

        TokenResponse tokenResponse;
        try {
            tokenResponse = kakaoRestClient.post()
                    .uri(TOKEN_URI)
                    .contentType(MediaType.APPLICATION_FORM_URLENCODED)
                    .body(tokenForm)
                    .retrieve()
                    .body(TokenResponse.class);
        } catch (RestClientResponseException httpFailure) {
            if (httpFailure.getStatusCode().is4xxClientError()
                    && httpFailure.getResponseBodyAsString().contains(UNKNOWN_AUTHORIZATION_CODE)) {
                throw new KakaoException.AuthFailedException();
            }
            if (httpFailure.getStatusCode().is5xxServerError()) {
                // 카카오 쪽 장애 — 우리 설정 문제가 아니다.
                log.warn("[카카오 로그인] 토큰 서버 오류(HTTP {})", httpFailure.getStatusCode().value());
                throw new KakaoException.ProviderUnavailableException();
            }
            log.error("[카카오 로그인] 토큰 발급 거절(HTTP {}) — 키·비밀 키·돌아올 주소 설정을 확인하세요.",
                    httpFailure.getStatusCode().value());
            throw new KakaoException.ProviderUnavailableException();
        } catch (RestClientException networkFailure) {
            log.warn("[카카오 로그인] 토큰 발급 실패({})", networkFailure.getClass().getSimpleName());
            throw new KakaoException.ProviderUnavailableException();
        }
        if (tokenResponse == null || !StringUtils.hasText(tokenResponse.accessToken())) {
            log.error("[카카오 로그인] 토큰 응답에 access_token 이 없습니다.");
            throw new KakaoException.ProviderUnavailableException();
        }
        return tokenResponse.accessToken();
    }

    private KakaoAccount requestAccount(String accessToken) {
        UserInfoResponse userInfoResponse;
        try {
            userInfoResponse = kakaoRestClient.get()
                    .uri(USER_URI)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                    .retrieve()
                    .body(UserInfoResponse.class);
        } catch (RestClientException userInfoFailure) {
            log.warn("[카카오 로그인] 회원 정보 조회 실패({})", userInfoFailure.getClass().getSimpleName());
            throw new KakaoException.ProviderUnavailableException();
        }
        if (userInfoResponse == null || userInfoResponse.id() == null) {
            log.error("[카카오 로그인] 회원 정보 응답에 id 가 없습니다.");
            throw new KakaoException.ProviderUnavailableException();
        }
        return new KakaoAccount(String.valueOf(userInfoResponse.id()), nicknameOf(userInfoResponse));
    }

    private String nicknameOf(UserInfoResponse userInfoResponse) {
        AccountBody kakaoAccount = userInfoResponse.kakaoAccount();
        if (kakaoAccount == null || kakaoAccount.profile() == null) {
            return null;
        }
        String nickname = kakaoAccount.profile().nickname();
        return StringUtils.hasText(nickname) ? nickname : null;
    }
}
