package com.duing.global.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.global.kakao.DisabledKakaoOAuthClient;
import com.duing.global.kakao.KakaoException;
import com.duing.global.kakao.KakaoOAuthClient;
import com.duing.global.kakao.KakaoProperties;
import com.duing.global.kakao.KakaoRestOAuthClient;
import com.duing.global.kakao.StubKakaoOAuthClient;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.http.HttpStatus;
import org.springframework.mock.env.MockEnvironment;

class KakaoLoginConfigTest {

    // 테스트 전용 더미 값 — 실 시크릿 아님.
    private static final String JWT_SECRET = "jwt-secret-for-test-that-is-long-enough-000000";
    private static final String HINT_SECRET = "hint-secret-for-test-that-is-long-enough-00000";
    private static final String TICKET_SECRET = "ticket-secret-for-test-that-is-long-enough-000";

    @Test
    @DisplayName("kakao 인데 네 값이 모두 있고 증표 키가 다른 키들과 다르면 문제가 없다")
    void completeKakaoSettingsHaveNoProblem() {
        assertThat(problemOf(kakaoSettings("rest-key", "client-secret", "https://duings.com/cb", TICKET_SECRET), false))
                .isEmpty();
    }

    @Test
    @DisplayName("kakao 인데 REST 키·비밀 키·돌아올 주소·증표 키 중 하나라도 비면 문제다")
    void missingKakaoValueIsProblem() {
        assertThat(problemOf(kakaoSettings("", "client-secret", "https://duings.com/cb", TICKET_SECRET), false)).isPresent();
        assertThat(problemOf(kakaoSettings("rest-key", " ", "https://duings.com/cb", TICKET_SECRET), false)).isPresent();
        assertThat(problemOf(kakaoSettings("rest-key", "client-secret", null, TICKET_SECRET), false)).isPresent();
        assertThat(problemOf(kakaoSettings("rest-key", "client-secret", "https://duings.com/cb", ""), false)).isPresent();
    }

    @Test
    @DisplayName("증표 키가 32바이트 미만이면 문제다")
    void shortTicketSecretIsProblem() {
        assertThat(problemOf(kakaoSettings("rest-key", "client-secret", "https://duings.com/cb",
                "0123456789012345678901234567890"), false)).isPresent();
    }

    @Test
    @DisplayName("증표 키가 로그인 토큰 키나 힌트 키와 같으면 문제다")
    void ticketSecretSharedWithOtherKeysIsProblem() {
        assertThat(problemOf(kakaoSettings("rest-key", "client-secret", "https://duings.com/cb", JWT_SECRET), false))
                .isPresent();
        assertThat(problemOf(kakaoSettings("rest-key", "client-secret", "https://duings.com/cb", HINT_SECRET), false))
                .isPresent();
    }

    @Test
    @DisplayName("stub 은 허용한 프로파일에서만 문제가 없다")
    void stubIsAllowedOnlyInNamedProfiles() {
        KakaoProperties stubSettings = new KakaoProperties("stub", null, null, null, null);

        assertThat(problemOf(stubSettings, true)).isEmpty();
        assertThat(problemOf(stubSettings, false)).isPresent();
    }

    @Test
    @DisplayName("값이 없거나 disabled 면 문제 없이 꺼진 상태다")
    void blankOrDisabledIsOffWithoutProblem() {
        assertThat(problemOf(new KakaoProperties(null, null, null, null, null), false)).isEmpty();
        assertThat(problemOf(new KakaoProperties("", null, null, null, null), false)).isEmpty();
        assertThat(problemOf(new KakaoProperties("disabled", null, null, null, null), false)).isEmpty();
    }

    @Test
    @DisplayName("알 수 없는 값은 문제다")
    void unknownProviderIsProblem() {
        assertThat(problemOf(new KakaoProperties("naver", null, null, null, null), true)).isPresent();
    }

    @Test
    @DisplayName("꺼진 상태의 클라이언트는 어떤 코드에도 '지금은 쓸 수 없음'으로 답한다")
    void disabledClientRejectsEveryCode() {
        // 전역 예외 처리기가 이 상태·코드를 그대로 응답에 싣는다 — 운영 기본값이 꺼짐이라 프론트가 가장 자주 만난다.
        assertThatThrownBy(() -> new DisabledKakaoOAuthClient().fetchAccount("stub:1001"))
                .isInstanceOfSatisfying(KakaoException.LoginDisabledException.class, disabled -> {
                    assertThat(disabled.getStatus()).isEqualTo(HttpStatus.SERVICE_UNAVAILABLE);
                    assertThat(disabled.getCode()).isEqualTo("KAKAO_LOGIN_DISABLED");
                });
    }

    @Test
    @DisplayName("설정에 문제가 있으면 기동을 막지 않고 꺼진 클라이언트를 쓴다")
    void brokenSettingsFallBackToDisabledClient() {
        KakaoProperties missingRestApiKey = kakaoSettings("", "client-secret", "https://duings.com/cb", TICKET_SECRET);

        assertThat(clientFor(missingRestApiKey, "prod")).isInstanceOf(DisabledKakaoOAuthClient.class);
    }

    @Test
    @DisplayName("stub 은 test 프로파일에서만 스텁을 쓰고, 운영 프로파일에서는 꺼진다")
    void stubIsUsedOnlyInLocalOrTestProfile() {
        KakaoProperties stubSettings = new KakaoProperties("stub", null, null, null, null);

        assertThat(clientFor(stubSettings, "test")).isInstanceOf(StubKakaoOAuthClient.class);
        assertThat(clientFor(stubSettings, "prod")).isInstanceOf(DisabledKakaoOAuthClient.class);
        assertThat(clientFor(stubSettings, "prod", "local")).isInstanceOf(DisabledKakaoOAuthClient.class);
    }

    @Test
    @DisplayName("설정이 온전하면 운영 프로파일에서 실제 카카오 클라이언트를 쓴다")
    void completeSettingsUseRestClientInProd() {
        KakaoProperties completeSettings = kakaoSettings("rest-key", "client-secret", "https://duings.com/cb", TICKET_SECRET);

        assertThat(clientFor(completeSettings, "prod")).isInstanceOf(KakaoRestOAuthClient.class);
    }

    private static KakaoOAuthClient clientFor(KakaoProperties kakaoProperties, String... activeProfiles) {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles(activeProfiles);
        return new KakaoLoginConfig().kakaoOAuthClient(kakaoProperties, environment, JWT_SECRET, HINT_SECRET);
    }

    private static KakaoProperties kakaoSettings(String restApiKey, String clientSecret, String redirectUri,
                                                 String linkTicketSecret) {
        return new KakaoProperties("kakao", restApiKey, clientSecret, redirectUri, linkTicketSecret);
    }

    private static Optional<String> problemOf(KakaoProperties kakaoProperties, boolean stubAllowed) {
        return KakaoLoginConfig.findProblem(kakaoProperties, stubAllowed, JWT_SECRET, HINT_SECRET);
    }
}
