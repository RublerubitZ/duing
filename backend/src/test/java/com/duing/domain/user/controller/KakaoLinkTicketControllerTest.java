package com.duing.domain.user.controller;

import static io.restassured.RestAssured.given;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserSocialAccount;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.repository.UserSocialAccountRepository;
import com.duing.domain.user.service.KakaoAuthRateLimiter;
import com.duing.global.kakao.KakaoLinkTicketProvider;
import com.duing.global.kakao.StubKakaoOAuthClient;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class KakaoLinkTicketControllerTest extends IntegrationTestBase {

    private static final String ALLOWED_ORIGIN = "http://localhost:3000";
    private static final String LINK_TICKET_PATH = "/api/v1/auth/kakao/link-ticket";
    private static final String KAKAO_USER_ID = "1001";

    @LocalServerPort
    private int port;

    @Autowired private UserRepository userRepository;
    @Autowired private UserSocialAccountRepository userSocialAccountRepository;
    @Autowired private KakaoLinkTicketProvider kakaoLinkTicketProvider;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
    }

    @Test
    @DisplayName("인가 코드를 주면 그 카카오 계정의 연결 증표와 닉네임을 받는다")
    void issuesLinkTicketForKakaoAccount() {
        Response response = requestLinkTicket("stub:" + KAKAO_USER_ID);

        response.then().statusCode(HttpStatus.OK.value())
                .body("data.kakaoNickname", equalTo(StubKakaoOAuthClient.STUB_NICKNAME));
        String linkTicket = response.then().extract().path("data.linkTicket");
        assertThat(kakaoLinkTicketProvider.parseKakaoUserId(linkTicket)).isEqualTo(KAKAO_USER_ID);
    }

    @Test
    @DisplayName("다른 회원에게 연결된 카카오 계정이어도 증표만 주고 그 회원으로 로그인시키지 않는다")
    void neverCreatesSessionEvenForLinkedKakaoAccount() {
        User otherMember = userRepository.saveAndFlush(UserFixture.unique());
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(otherMember.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));

        Response response = requestLinkTicket("stub:" + KAKAO_USER_ID);

        response.then().statusCode(HttpStatus.OK.value()).body("data.user", nullValue());
        assertThat(response.getHeaders().getValues(HttpHeaders.SET_COOKIE)).isEmpty();
    }

    @Test
    @DisplayName("틀린 인가 코드는 400 과 인증 실패 코드를 받는다")
    void wrongAuthorizationCodeIsRejected() {
        requestLinkTicket("code-kakao-never-issued").then().statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", equalTo("KAKAO_AUTH_FAILED"));
    }

    @Test
    @DisplayName("허용된 출처가 아닌 요청은 증표를 받을 수 없다")
    void requestWithoutAllowedOriginIsForbidden() {
        given().contentType(ContentType.JSON)
                .body(Map.of("code", "stub:" + KAKAO_USER_ID))
                .when().post(LINK_TICKET_PATH)
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("증표 발급과 카카오 로그인은 같은 요청 한도를 함께 쓴다")
    void sharesRateLimitWithKakaoLogin() {
        // 두 API 를 반씩 불러 한도를 채운다 — 한쪽만으로는 한도에 닿지 않는다.
        for (int requestPair = 0; requestPair < KakaoAuthRateLimiter.PER_MINUTE_LIMIT / 2; requestPair++) {
            requestLinkTicket("stub:" + KAKAO_USER_ID).then().statusCode(HttpStatus.OK.value());
            given().contentType(ContentType.JSON).header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
                    .body(Map.of("code", "stub:" + KAKAO_USER_ID))
                    .when().post("/api/v1/auth/web/kakao/login")
                    .then().statusCode(HttpStatus.OK.value());
        }

        requestLinkTicket("stub:" + KAKAO_USER_ID).then().statusCode(HttpStatus.TOO_MANY_REQUESTS.value())
                .body("code", equalTo("KAKAO_RATE_LIMITED"));
    }

    private Response requestLinkTicket(String authorizationCode) {
        return given().contentType(ContentType.JSON)
                .header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
                .body(Map.of("code", authorizationCode))
                .when().post(LINK_TICKET_PATH);
    }
}
