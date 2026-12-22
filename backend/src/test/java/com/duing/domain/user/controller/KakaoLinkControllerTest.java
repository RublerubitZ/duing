package com.duing.domain.user.controller;

import static io.restassured.RestAssured.given;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.endsWith;
import static org.hamcrest.Matchers.equalTo;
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
import com.duing.global.auth.JwtTokenProvider;
import com.duing.global.kakao.KakaoLinkTicketProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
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
class KakaoLinkControllerTest extends IntegrationTestBase {

    private static final String RAW_PASSWORD = "Abcd1234!";
    private static final String ALLOWED_ORIGIN = "http://localhost:3000";
    private static final String KAKAO_LINK_PATH = "/api/v1/users/me/kakao-link";
    private static final String KAKAO_USER_ID = "1001";
    private static final String OTHER_KAKAO_USER_ID = "2002";

    @LocalServerPort
    private int port;

    @Autowired private UserRepository userRepository;
    @Autowired private UserSocialAccountRepository userSocialAccountRepository;
    @Autowired private PasswordEncoder passwordEncoder;
    @Autowired private JwtTokenProvider jwtTokenProvider;
    @Autowired private KakaoLinkTicketProvider kakaoLinkTicketProvider;
    @Autowired private JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
    }

    @Test
    @DisplayName("증표와 현재 비밀번호로 연결하면 그 카카오 계정으로 로그인된다")
    void linkingLetsKakaoAccountLogIn() {
        User member = saveMember();

        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.CREATED.value());

        kakaoLogin(KAKAO_USER_ID).then().statusCode(HttpStatus.OK.value())
                .body("data.linked", equalTo(true))
                .body("data.user.studentId", equalTo(member.getStudentId()));
    }

    @Test
    @DisplayName("연결해도 지금 쓰던 로그인은 끊기지 않는다")
    void linkingKeepsCurrentSession() {
        User member = saveMember();
        String accessToken = tokenFor(member);

        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.CREATED.value());

        given().header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .when().get("/api/v1/users/me")
                .then().statusCode(HttpStatus.OK.value());
    }

    @Test
    @DisplayName("현재 비밀번호가 틀리면 연결되지 않고 비밀번호 오류 코드를 받는다")
    void wrongPasswordDoesNotLink() {
        User member = saveMember();

        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), "Wrong-password1!")
                .then().statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", equalTo("INVALID_CURRENT_PASSWORD"));

        assertThat(activeLinkCount()).isZero();
    }

    @Test
    @DisplayName("변조된 증표는 비밀번호가 맞아도 연결되지 않는다")
    void tamperedTicketIsRejected() {
        User member = saveMember();
        String tamperedTicket = kakaoLinkTicketProvider.create(KAKAO_USER_ID) + "x";

        link(member, tamperedTicket, RAW_PASSWORD)
                .then().statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", equalTo("KAKAO_LINK_TICKET_INVALID"));
    }

    @Test
    @DisplayName("헤더가 null 인 위조 증표는 서버 오류가 아니라 증표 오류로 거절된다")
    void nullHeaderTicketIsRejected() {
        User member = saveMember();
        Base64.Encoder base64Url = Base64.getUrlEncoder().withoutPadding();
        String nullHeaderTicket = base64Url.encodeToString("null".getBytes(StandardCharsets.UTF_8)) + "."
                + base64Url.encodeToString("{}".getBytes(StandardCharsets.UTF_8)) + ".forged-signature";

        link(member, nullHeaderTicket, RAW_PASSWORD)
                .then().statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", equalTo("KAKAO_LINK_TICKET_INVALID"));
    }

    @Test
    @DisplayName("로그인 토큰을 증표 자리에 넣어도 연결되지 않는다")
    void loginTokenIsNotAcceptedAsTicket() {
        User member = saveMember();

        link(member, tokenFor(member), RAW_PASSWORD)
                .then().statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", equalTo("KAKAO_LINK_TICKET_INVALID"));
    }

    @Test
    @DisplayName("관리자 계정에는 카카오 계정을 연결할 수 없다")
    void adminCannotLinkKakaoAccount() {
        User admin = saveMember();
        jdbcTemplate.update("UPDATE users SET role = 'ADMIN' WHERE id = ?", admin.getId());

        link(admin, kakaoLinkTicketProvider.create(KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.FORBIDDEN.value())
                .body("code", equalTo("KAKAO_ADMIN_NOT_ALLOWED"));

        assertThat(userSocialAccountRepository.findByUserIdAndProvider(admin.getId(), SocialProvider.KAKAO)).isEmpty();
    }

    @Test
    @DisplayName("다른 회원에게 연결된 카카오 계정은 연결할 수 없다")
    void kakaoAccountLinkedToAnotherMemberIsRejected() {
        User otherMember = saveMember();
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(otherMember.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));
        User member = saveMember();

        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.CONFLICT.value())
                .body("code", equalTo("KAKAO_ACCOUNT_ALREADY_LINKED"));
    }

    @Test
    @DisplayName("비밀번호가 틀리면 그 카카오 계정이 이미 연결됐는지 알려 주지 않는다")
    void linkStateIsNotRevealedWithoutPassword() {
        User otherMember = saveMember();
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(otherMember.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));
        User member = saveMember();

        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), "Wrong-password1!")
                .then().statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", equalTo("INVALID_CURRENT_PASSWORD"));
    }

    @Test
    @DisplayName("이미 다른 카카오 계정을 연결한 회원은 해제하기 전에는 새 계정을 연결할 수 없다")
    void memberWithAnotherKakaoAccountIsRejected() {
        User member = saveMember();
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, OTHER_KAKAO_USER_ID));

        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.CONFLICT.value())
                .body("code", equalTo("KAKAO_LINK_EXISTS"));
    }

    @Test
    @DisplayName("같은 카카오 계정을 다시 연결해도 성공하고 연결은 하나로 남는다")
    void relinkingSamePairIsIdempotent() {
        User member = saveMember();
        String linkTicket = kakaoLinkTicketProvider.create(KAKAO_USER_ID);

        link(member, linkTicket, RAW_PASSWORD).then().statusCode(HttpStatus.CREATED.value());
        link(member, linkTicket, RAW_PASSWORD).then().statusCode(HttpStatus.CREATED.value());

        assertThat(activeLinkCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("비밀번호를 여러 번 틀리면 맞는 비밀번호로도 잠시 연결할 수 없다")
    void repeatedWrongPasswordsAreRateLimited() {
        User member = saveMember();
        String linkTicket = kakaoLinkTicketProvider.create(KAKAO_USER_ID);
        for (int failedAttempt = 0; failedAttempt < 5; failedAttempt++) {
            link(member, linkTicket, "Wrong-password1!");
        }

        link(member, linkTicket, RAW_PASSWORD).then().statusCode(HttpStatus.TOO_MANY_REQUESTS.value());

        assertThat(activeLinkCount()).isZero();
    }

    @Test
    @DisplayName("비밀번호 변경에서 틀린 횟수와 카카오 연결에서 틀린 횟수는 한 한도로 합산된다")
    void wrongPasswordsAcrossPasswordChangeAndLinkShareOneLimit() {
        User member = saveMember();
        String linkTicket = kakaoLinkTicketProvider.create(KAKAO_USER_ID);
        for (int failedAttempt = 0; failedAttempt < 3; failedAttempt++) {
            given().contentType(ContentType.JSON)
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenFor(member))
                    .body(Map.of("currentPassword", "Wrong-password1!", "newPassword", "New5678!"))
                    .when().patch("/api/v1/users/me/password")
                    .then().statusCode(HttpStatus.BAD_REQUEST.value());
        }
        for (int failedAttempt = 0; failedAttempt < 2; failedAttempt++) {
            link(member, linkTicket, "Wrong-password1!").then().statusCode(HttpStatus.BAD_REQUEST.value());
        }

        link(member, linkTicket, RAW_PASSWORD).then().statusCode(HttpStatus.TOO_MANY_REQUESTS.value());
    }

    @Test
    @DisplayName("같은 카카오 계정을 두 회원이 동시에 연결하면 한 사람만 성공하고 다른 사람은 409 를 받는다")
    void concurrentLinksOfSameKakaoAccountLetOnlyOneSucceed() throws Exception {
        User firstMember = saveMember();
        User secondMember = saveMember();
        String linkTicket = kakaoLinkTicketProvider.create(KAKAO_USER_ID);
        CountDownLatch startSignal = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            List<Future<Integer>> pendingStatusCodes = new ArrayList<>();
            for (User member : List.of(firstMember, secondMember)) {
                pendingStatusCodes.add(executor.submit(() -> {
                    startSignal.await();
                    return link(member, linkTicket, RAW_PASSWORD).statusCode();
                }));
            }
            startSignal.countDown();

            // 두 요청이 실제로 겹치면 유일 인덱스 위반이, 겹치지 않으면 사전 검사가 409 를 낸다 — 어느 쪽이든 결과는 같아야 한다.
            assertThat(List.of(
                    pendingStatusCodes.get(0).get(30, TimeUnit.SECONDS),
                    pendingStatusCodes.get(1).get(30, TimeUnit.SECONDS)))
                    .containsExactlyInAnyOrder(HttpStatus.CREATED.value(), HttpStatus.CONFLICT.value());
        } finally {
            executor.shutdownNow();
        }
        assertThat(activeLinkCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("로그인하지 않으면 연결할 수 없다")
    void anonymousRequestIsUnauthorized() {
        given().contentType(ContentType.JSON)
                .body(Map.of("linkTicket", kakaoLinkTicketProvider.create(KAKAO_USER_ID),
                        "currentPassword", RAW_PASSWORD))
                .when().post(KAKAO_LINK_PATH)
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    @Test
    @DisplayName("증표나 비밀번호가 비어 있으면 400 이다")
    void blankFieldsAreRejected() {
        User member = saveMember();

        link(member, "", RAW_PASSWORD).then().statusCode(HttpStatus.BAD_REQUEST.value());
        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), "")
                .then().statusCode(HttpStatus.BAD_REQUEST.value());
    }

    @Test
    @DisplayName("연결하지 않은 회원의 조회는 연결 없음이다")
    void linkStatusOfUnlinkedMember() {
        User member = saveMember();

        getLink(member).then().statusCode(HttpStatus.OK.value())
                .body("data.linked", equalTo(false))
                .body("data.linkedAt", nullValue());
    }

    @Test
    @DisplayName("연결한 회원의 조회는 연결일을 UTC 시각으로 주고 카카오 회원번호는 싣지 않는다")
    void linkStatusOfLinkedMember() {
        User member = saveMember();
        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.CREATED.value());

        getLink(member).then().statusCode(HttpStatus.OK.value())
                .body("data.linked", equalTo(true))
                .body("data.linkedAt", endsWith("Z"))
                // 응답에는 두 값뿐이다 — 카카오 회원번호를 싣지 않는다.
                .body("data.size()", equalTo(2));
    }

    @Test
    @DisplayName("해제하면 그 카카오 계정으로 더는 로그인되지 않고 회원번호가 지워진다")
    void unlinkingStopsKakaoLogin() {
        User member = saveMember();
        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.CREATED.value());

        unlink(member).then().statusCode(HttpStatus.NO_CONTENT.value());

        kakaoLogin(KAKAO_USER_ID).then().statusCode(HttpStatus.OK.value()).body("data.linked", equalTo(false));
        getLink(member).then().body("data.linked", equalTo(false));
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM user_social_account WHERE provider_user_id IS NOT NULL", Integer.class)).isZero();
    }

    @Test
    @DisplayName("연결이 없어도 해제는 성공한다")
    void unlinkingWithoutLinkSucceeds() {
        User member = saveMember();

        unlink(member).then().statusCode(HttpStatus.NO_CONTENT.value());
    }

    @Test
    @DisplayName("해제해도 지금 쓰던 로그인은 끊기지 않는다")
    void unlinkingKeepsCurrentSession() {
        User member = saveMember();
        String accessToken = tokenFor(member);
        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.CREATED.value());

        unlink(member).then().statusCode(HttpStatus.NO_CONTENT.value());

        given().header(HttpHeaders.AUTHORIZATION, "Bearer " + accessToken)
                .when().get("/api/v1/users/me")
                .then().statusCode(HttpStatus.OK.value());
    }

    @Test
    @DisplayName("해제한 뒤에는 다른 카카오 계정을 연결할 수 있다")
    void memberCanLinkAnotherKakaoAccountAfterUnlinking() {
        User member = saveMember();
        link(member, kakaoLinkTicketProvider.create(KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.CREATED.value());
        unlink(member).then().statusCode(HttpStatus.NO_CONTENT.value());

        link(member, kakaoLinkTicketProvider.create(OTHER_KAKAO_USER_ID), RAW_PASSWORD)
                .then().statusCode(HttpStatus.CREATED.value());

        kakaoLogin(OTHER_KAKAO_USER_ID).then().body("data.linked", equalTo(true));
    }

    @Test
    @DisplayName("로그인하지 않으면 연결을 조회하거나 해제할 수 없다")
    void anonymousCannotReadOrUnlink() {
        given().when().get(KAKAO_LINK_PATH).then().statusCode(HttpStatus.UNAUTHORIZED.value());
        given().when().delete(KAKAO_LINK_PATH).then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    private Response link(User member, String linkTicket, String currentPassword) {
        return given().contentType(ContentType.JSON)
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenFor(member))
                .body(Map.of("linkTicket", linkTicket, "currentPassword", currentPassword))
                .when().post(KAKAO_LINK_PATH);
    }

    private Response getLink(User member) {
        return given().header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenFor(member))
                .when().get(KAKAO_LINK_PATH);
    }

    private Response unlink(User member) {
        return given().header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenFor(member))
                .when().delete(KAKAO_LINK_PATH);
    }

    private Response kakaoLogin(String kakaoUserId) {
        return given().contentType(ContentType.JSON)
                .header(HttpHeaders.ORIGIN, ALLOWED_ORIGIN)
                .body(Map.of("code", "stub:" + kakaoUserId))
                .when().post("/api/v1/auth/web/kakao/login");
    }

    private int activeLinkCount() {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM user_social_account WHERE deleted_at IS NULL", Integer.class);
    }

    private String tokenFor(User member) {
        return jwtTokenProvider.createToken(member.getId(), member.getRole().name(), member.getTokenVersion());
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
}
