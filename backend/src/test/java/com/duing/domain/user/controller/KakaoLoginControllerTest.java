package com.duing.domain.user.controller;

import static io.restassured.RestAssured.given;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.entity.UserSocialAccount;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.repository.UserSocialAccountRepository;
import com.duing.domain.user.service.KakaoAuthRateLimiter;
import com.duing.domain.user.service.LoginAttemptRateLimiter;
import com.duing.global.auth.WebAuthCookieService;
import com.duing.global.kakao.StubKakaoOAuthClient;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.crypto.password.PasswordEncoder;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class KakaoLoginControllerTest extends IntegrationTestBase {

    private static final String RAW_PASSWORD = "Abcd1234!";
    private static final String ALLOWED_ORIGIN = "http://localhost:3000";
    private static final String KAKAO_LOGIN_PATH = "/api/v1/auth/web/kakao/login";
    private static final String KAKAO_USER_ID = "1001";

    @LocalServerPort
    private int port;

    @Autowired private UserRepository userRepository;
    @Autowired private UserSocialAccountRepository userSocialAccountRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private LoginAttemptRateLimiter loginAttemptRateLimiter;
    @Autowired private JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        loginAttemptRateLimiter.reset();
    }

    @Test
    @DisplayName("연결된 카카오 계정으로 로그인하면 회원 정보와 로그인 쿠키 3종을 받는다")
    void linkedKakaoAccountLogsInWithCookies() {
        User member = saveMember();
        linkKakao(member, KAKAO_USER_ID);

        Response response = kakaoLogin("stub:" + KAKAO_USER_ID);

        response.then().statusCode(HttpStatus.OK.value())
                .body("data.linked", equalTo(true))
                .body("data.user.studentId", equalTo(member.getStudentId()))
                .body("data.linkTicket", nullValue())
                .body("data.kakaoNickname", nullValue());
        assertThat(setCookieNames(response)).containsExactlyInAnyOrder(
                WebAuthCookieService.ACCESS_COOKIE_NAME,
                WebAuthCookieService.REFRESH_COOKIE_NAME,
                WebAuthCookieService.AUTH_HINT_COOKIE_NAME);
        // 학번 로그인과 같은 인증 이벤트가 남는다 — 로그인 이력·보안 조사가 카카오 로그인을 놓치지 않게.
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM auth_event WHERE user_id = ? AND event_type = 'LOGIN'",
                Integer.class, member.getId())).isEqualTo(1);
    }

    @Test
    @DisplayName("카카오 로그인은 마지막 로그인 시각을 남긴다")
    void kakaoLoginRecordsLastLoginAt() {
        User member = saveMember();
        linkKakao(member, KAKAO_USER_ID);

        kakaoLogin("stub:" + KAKAO_USER_ID).then().statusCode(HttpStatus.OK.value());

        assertThat(userRepository.findById(member.getId()).orElseThrow().getLastLoginAt()).isNotNull();
    }

    @Test
    @DisplayName("연결되지 않은 카카오 계정은 로그인시키지 않고 연결 증표와 닉네임을 돌려준다")
    void unlinkedKakaoAccountGetsLinkTicketWithoutSession() {
        saveMember();

        Response response = kakaoLogin("stub:" + KAKAO_USER_ID);

        response.then().statusCode(HttpStatus.OK.value())
                .body("data.linked", equalTo(false))
                .body("data.user", nullValue())
                .body("data.linkTicket", notNullValue())
                .body("data.kakaoNickname", equalTo(StubKakaoOAuthClient.STUB_NICKNAME));
        assertThat(setCookieNames(response)).isEmpty();
    }

    @Test
    @DisplayName("카카오가 닉네임을 주지 않아도 연결 증표는 발급된다")
    void missingNicknameStillIssuesLinkTicket() {
        kakaoLogin("stub-nonick:" + KAKAO_USER_ID).then().statusCode(HttpStatus.OK.value())
                .body("data.linked", equalTo(false))
                .body("data.linkTicket", notNullValue())
                .body("data.kakaoNickname", nullValue());
    }

    @Test
    @DisplayName("연결 증표를 로그인 토큰 자리에 넣어도 인증되지 않는다")
    void linkTicketIsNotAcceptedAsLoginToken() {
        String linkTicket = kakaoLogin("stub:" + KAKAO_USER_ID).then().statusCode(HttpStatus.OK.value())
                .extract().path("data.linkTicket");

        given().header(HttpHeaders.AUTHORIZATION, "Bearer " + linkTicket)
                .when().get("/api/v1/users/me")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
        given().cookie(WebAuthCookieService.ACCESS_COOKIE_NAME, linkTicket)
                .when().get("/api/v1/users/me")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    @Test
    @DisplayName("틀린 인가 코드는 400 과 인증 실패 코드를 받는다")
    void wrongAuthorizationCodeIsRejected() {
        Response response = kakaoLogin("code-kakao-never-issued");

        response.then().statusCode(HttpStatus.BAD_REQUEST.value()).body("code", equalTo("KAKAO_AUTH_FAILED"));
        assertThat(setCookieNames(response)).isEmpty();
    }

    @Test
    @DisplayName("카카오가 응답하지 않으면 502 와 제공자 장애 코드를 받는다")
    void providerOutageIsReportedAsBadGateway() {
        kakaoLogin("stub-unavailable").then().statusCode(HttpStatus.BAD_GATEWAY.value())
                .body("code", equalTo("KAKAO_PROVIDER_UNAVAILABLE"));
    }

    @Test
    @DisplayName("인가 코드가 없거나 512자를 넘으면 400 이다")
    void missingOrOversizedCodeIsRejected() {
        given().contentType(ContentType.JSON).header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
                .body(Map.of("rememberMe", false))
                .when().post(KAKAO_LOGIN_PATH)
                .then().statusCode(HttpStatus.BAD_REQUEST.value());
        kakaoLogin("c".repeat(513)).then().statusCode(HttpStatus.BAD_REQUEST.value());
    }

    @Test
    @DisplayName("허용된 출처가 아닌 요청은 카카오 로그인을 할 수 없다")
    void requestWithoutAllowedOriginIsForbidden() {
        User member = saveMember();
        linkKakao(member, KAKAO_USER_ID);

        given().contentType(ContentType.JSON)
                .body(Map.of("code", "stub:" + KAKAO_USER_ID))
                .when().post(KAKAO_LOGIN_PATH)
                .then().statusCode(HttpStatus.FORBIDDEN.value());
        given().contentType(ContentType.JSON).header(HttpHeaders.ORIGIN, "https://evil.example")
                .body(Map.of("code", "stub:" + KAKAO_USER_ID))
                .when().post(KAKAO_LOGIN_PATH)
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("정지된 회원은 카카오로도 로그인할 수 없고 기존 로그인과 같은 안내를 받는다")
    void suspendedMemberCannotLogInWithKakao() {
        User member = saveMember();
        linkKakao(member, KAKAO_USER_ID);
        jdbcTemplate.update("UPDATE users SET status = 'SUSPENDED' WHERE id = ?", member.getId());

        Response response = kakaoLogin("stub:" + KAKAO_USER_ID);

        response.then().statusCode(HttpStatus.FORBIDDEN.value()).body("code", equalTo("ACCOUNT_SUSPENDED"));
        assertThat(setCookieNames(response)).isEmpty();
    }

    @Test
    @DisplayName("연결한 뒤 관리자가 된 회원은 카카오로 로그인할 수 없고 세션도 받지 않는다")
    void adminCannotLogInWithKakao() {
        User member = saveMember();
        linkKakao(member, KAKAO_USER_ID);
        jdbcTemplate.update("UPDATE users SET role = 'ADMIN' WHERE id = ?", member.getId());

        Response response = kakaoLogin("stub:" + KAKAO_USER_ID);

        response.then().statusCode(HttpStatus.FORBIDDEN.value()).body("code", equalTo("KAKAO_ADMIN_NOT_ALLOWED"));
        assertThat(setCookieNames(response)).isEmpty();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM auth_session WHERE user_id = ?", Integer.class, member.getId())).isZero();
    }

    @Test
    @DisplayName("비밀번호 오입력으로 잠긴 회원은 잠긴 동안 카카오로도 로그인할 수 없고 학번 로그인과 같은 안내를 받으며, 잠금·실패 횟수·마지막 로그인 시각은 그대로다")
    void lockedMemberCannotLogInWithKakao() {
        User member = saveMember();
        linkKakao(member, KAKAO_USER_ID);
        for (int failedAttempt = 0; failedAttempt < 5; failedAttempt++) {
            passwordLogin(member, "Wrong-password1!").then().statusCode(HttpStatus.UNAUTHORIZED.value());
        }
        Response passwordLockedResponse = passwordLogin(member, RAW_PASSWORD);
        passwordLockedResponse.then().statusCode(HttpStatus.TOO_MANY_REQUESTS.value());
        User lockedMember = userRepository.findById(member.getId()).orElseThrow();

        Response response = kakaoLogin("stub:" + KAKAO_USER_ID);

        response.then().statusCode(passwordLockedResponse.statusCode())
                .body("message", equalTo(passwordLockedResponse.path("message")))
                .body("code", equalTo(passwordLockedResponse.path("code")));
        assertThat(setCookieNames(response)).isEmpty();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM auth_session WHERE user_id = ?", Integer.class, member.getId())).isZero();
        User afterKakaoLogin = userRepository.findById(member.getId()).orElseThrow();
        assertThat(afterKakaoLogin.getLockedUntil()).isEqualTo(lockedMember.getLockedUntil());
        assertThat(afterKakaoLogin.getFailedLoginAttempts()).isEqualTo(lockedMember.getFailedLoginAttempts());
        assertThat(afterKakaoLogin.getLastLoginAt()).isEqualTo(lockedMember.getLastLoginAt());
    }

    @Test
    @DisplayName("잠금 시각이 지난 회원은 카카오로 로그인되고 비밀번호 실패 횟수는 그대로 남는다")
    void kakaoLoginWorksAfterLockExpires() {
        User member = saveMember();
        linkKakao(member, KAKAO_USER_ID);
        // 잠금 판정과 같은 JVM 기본 존 벽시계로 하루 전을 넣는다 — 존이 달라도 지난 잠금이 된다.
        jdbcTemplate.update("UPDATE users SET locked_until = ?, failed_login_attempts = 2 WHERE id = ?",
                LocalDateTime.now().minusDays(1), member.getId());

        kakaoLogin("stub:" + KAKAO_USER_ID).then().statusCode(HttpStatus.OK.value())
                .body("data.linked", equalTo(true));

        assertThat(userRepository.findById(member.getId()).orElseThrow().getFailedLoginAttempts()).isEqualTo(2);
    }

    @Test
    @DisplayName("탈퇴한 회원에게 남아 있던 연결은 로그인시키지 않고 해제한다")
    void staleLinkOfWithdrawnMemberIsReleased() {
        User member = saveMember();
        linkKakao(member, KAKAO_USER_ID);
        jdbcTemplate.update("UPDATE users SET deleted_at = NOW() WHERE id = ?", member.getId());

        Response response = kakaoLogin("stub:" + KAKAO_USER_ID);

        response.then().statusCode(HttpStatus.OK.value()).body("data.linked", equalTo(false));
        assertThat(setCookieNames(response)).isEmpty();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM user_social_account WHERE deleted_at IS NULL", Integer.class)).isZero();
    }

    @Test
    @DisplayName("같은 IP 에서 1분에 60번을 넘는 카카오 로그인 요청은 429 다 — 실패한 요청도 센다")
    void requestOverLimitWithinMinuteIsRateLimited() {
        for (int requestCount = 0; requestCount < KakaoAuthRateLimiter.PER_MINUTE_LIMIT; requestCount++) {
            kakaoLogin("code-kakao-never-issued").then().statusCode(HttpStatus.BAD_REQUEST.value());
        }

        kakaoLogin("stub:" + KAKAO_USER_ID).then().statusCode(HttpStatus.TOO_MANY_REQUESTS.value())
                .body("code", equalTo("KAKAO_RATE_LIMITED"));
    }

    private Response kakaoLogin(String authorizationCode) {
        return given().contentType(ContentType.JSON)
                .header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
                .body(Map.of("code", authorizationCode, "rememberMe", false))
                .when().post(KAKAO_LOGIN_PATH);
    }

    private Response passwordLogin(User member, String password) {
        return given().contentType(ContentType.JSON)
                .header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
                .body(Map.of("studentId", member.getStudentId(), "password", password))
                .when().post("/api/v1/auth/web/login");
    }

    private User saveMember() {
        long unique = sequence.incrementAndGet();
        return userRepository.save(User.create(
                String.format("%08d", unique % 100_000_000L),
                "카카오테스터",
                passwordEncoder.encode(RAW_PASSWORD),
                UserRole.STUDENT,
                Grade.JUNIOR,
                College.IT_ENGINEERING,
                "컴퓨터정보공학부",
                String.format("010-%04d-%04d", (unique / 10_000) % 10_000, unique % 10_000),
                LocalDateTime.now()));
    }

    private void linkKakao(User member, String kakaoUserId) {
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, kakaoUserId));
    }

    private List<String> setCookieNames(Response response) {
        return response.getHeaders().getValues(HttpHeaders.SET_COOKIE).stream()
                .map(setCookie -> setCookie.substring(0, setCookie.indexOf('=')))
                .toList();
    }
}
