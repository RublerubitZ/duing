package com.duing.domain.user.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.user.entity.AdminUserAction;
import com.duing.domain.user.entity.AdminUserActionLog;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.SessionPlatform;
import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.entity.UserSocialAccount;
import com.duing.domain.user.repository.AdminUserActionLogRepository;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.repository.UserSocialAccountRepository;
import com.duing.domain.user.service.AuthSessionService;
import com.duing.domain.user.service.dto.command.IssueSessionCommand;
import com.duing.domain.user.service.dto.query.IssuedSession;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.response.Response;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import org.hamcrest.Matchers;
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

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AdminUserRoleControllerTest extends IntegrationTestBase {

    private static final String KAKAO_USER_ID = "1001";

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired UserSocialAccountRepository userSocialAccountRepository;
    @Autowired AdminUserActionLogRepository actionLogRepository;
    @Autowired AuthSessionService authSessionService;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    private User roleManager;
    private String roleManagerToken;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        roleManager = saveUser("역할관리자", UserRole.ADMIN);
        roleManagerToken = tokenFor(roleManager);
        // 테스트 설정의 duing.admin.role-manager-user-id 가 1 이다 — RESTART IDENTITY 라 첫 저장 사용자가 그 사람이다.
        assertThat(roleManager.getId()).isEqualTo(1L);
    }

    @Test
    @DisplayName("역할 관리자가 회원을 관리자로 지정하면 역할이 바뀌고 토큰·세션이 무효화되며 지정 감사 로그가 남는다")
    void grantAdminRole() {
        User target = saveUser("지정대상", UserRole.STUDENT);
        int tokenVersionBefore = target.getTokenVersion();
        IssuedSession issuedSession = authSessionService.issue(new IssueSessionCommand(
                target.getId(), SessionPlatform.WEB, null, null, "127.0.0.1", false));

        changeRole(roleManagerToken, target.getId(), "ADMIN")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        User reloaded = userRepository.findById(target.getId()).orElseThrow();
        assertThat(reloaded.getRole()).isEqualTo(UserRole.ADMIN);
        assertThat(reloaded.getTokenVersion()).isEqualTo(tokenVersionBefore + 1);
        RestAssured.given()
                .contentType("application/json")
                .body("{\"refreshToken\":\"%s\"}".formatted(issuedSession.refreshToken()))
                .when().post("/api/v1/auth/refresh")
                .then()
                .statusCode(HttpStatus.UNAUTHORIZED.value())
                .body("code", Matchers.equalTo("AUTH_SESSION_EXPIRED"));

        List<AdminUserActionLog> logs = actionLogRepository.findAll();
        assertThat(logs).hasSize(1);
        assertThat(logs.get(0).getAction()).isEqualTo(AdminUserAction.ADMIN_ROLE_GRANTED);
        assertThat(logs.get(0).getActorUserId()).isEqualTo(roleManager.getId());
        assertThat(logs.get(0).getTargetUserId()).isEqualTo(target.getId());
        assertThat(logs.get(0).getReason()).isNull();
    }

    @Test
    @DisplayName("역할 관리자가 관리자를 해제하면 학생 역할로 돌아가고 해제 감사 로그가 남는다")
    void revokeAdminRole() {
        User target = saveUser("해제대상", UserRole.ADMIN);
        int tokenVersionBefore = target.getTokenVersion();

        changeRole(roleManagerToken, target.getId(), "STUDENT")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        User reloaded = userRepository.findById(target.getId()).orElseThrow();
        assertThat(reloaded.getRole()).isEqualTo(UserRole.STUDENT);
        assertThat(reloaded.getTokenVersion()).isEqualTo(tokenVersionBefore + 1);
        assertThat(actionLogRepository.findAll())
                .extracting(AdminUserActionLog::getAction)
                .containsExactly(AdminUserAction.ADMIN_ROLE_REVOKED);
    }

    @Test
    @DisplayName("카카오를 연결한 회원을 관리자로 지정하면 연결이 해제되고 카카오 회원번호가 남지 않는다")
    void grantReleasesKakaoLink() {
        User target = saveUser("카카오연결회원", UserRole.STUDENT);
        linkKakao(target);

        changeRole(roleManagerToken, target.getId(), "ADMIN")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(userSocialAccountRepository.findByUserIdAndProvider(target.getId(), SocialProvider.KAKAO)).isEmpty();
        assertThat(storedKakaoUserIdCount()).isZero();
    }

    @Test
    @DisplayName("관리자를 해제할 때는 남아 있던 카카오 연결을 건드리지 않는다")
    void revokeKeepsKakaoLink() {
        User target = saveUser("카카오연결관리자", UserRole.ADMIN);
        linkKakao(target);

        changeRole(roleManagerToken, target.getId(), "STUDENT")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertKakaoLinked(target);
    }

    @Test
    @DisplayName("이용 정지된 회원의 관리자 지정이 거절되면 카카오 연결은 그대로다")
    void rejectedGrantKeepsKakaoLink() {
        User suspended = saveUser("카카오정지회원", UserRole.STUDENT);
        suspended.suspend();
        userRepository.saveAndFlush(suspended);
        linkKakao(suspended);

        changeRole(roleManagerToken, suspended.getId(), "ADMIN")
                .then()
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", Matchers.equalTo("SUSPENDED_ADMIN_GRANT_NOT_ALLOWED"));

        assertKakaoLinked(suspended);
    }

    @Test
    @DisplayName("역할 관리자가 아닌 관리자가 역할을 바꾸려 하면 403 이고 대상은 그대로다")
    void otherAdminForbidden() {
        User otherAdmin = saveUser("다른관리자", UserRole.ADMIN);
        User target = saveUser("대상학생", UserRole.STUDENT);
        linkKakao(target);

        changeRole(tokenFor(otherAdmin), target.getId(), "ADMIN")
                .then().statusCode(HttpStatus.FORBIDDEN.value());

        User reloaded = userRepository.findById(target.getId()).orElseThrow();
        assertThat(reloaded.getRole()).isEqualTo(UserRole.STUDENT);
        assertThat(reloaded.getTokenVersion()).isEqualTo(target.getTokenVersion());
        assertThat(actionLogRepository.findAll()).isEmpty();
        assertKakaoLinked(target);
    }

    @Test
    @DisplayName("역할 관리자가 아닌 관리자는 없는 회원을 대상으로 해도 404 가 아닌 403 을 받는다 — 대상 존재 여부를 알 수 없다")
    void otherAdminForbiddenBeforeTargetLookup() {
        User otherAdmin = saveUser("다른관리자", UserRole.ADMIN);

        changeRole(tokenFor(otherAdmin), 999_999L, "ADMIN")
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("학생이 역할을 바꾸려 하면 403 을 반환한다")
    void studentForbidden() {
        User student = saveUser("일반학생", UserRole.STUDENT);
        User target = saveUser("대상학생", UserRole.STUDENT);

        changeRole(tokenFor(student), target.getId(), "ADMIN")
                .then().statusCode(HttpStatus.FORBIDDEN.value());

        assertThat(userRepository.findById(target.getId()).orElseThrow().getRole()).isEqualTo(UserRole.STUDENT);
    }

    @Test
    @DisplayName("역할 관리자가 자기 자신의 역할을 바꾸려 하면 400 을 반환한다")
    void selfRoleChangeRejected() {
        changeRole(roleManagerToken, roleManager.getId(), "STUDENT")
                .then()
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", Matchers.equalTo("SELF_ROLE_CHANGE_NOT_ALLOWED"));

        assertThat(userRepository.findById(roleManager.getId()).orElseThrow().getRole()).isEqualTo(UserRole.ADMIN);
    }

    @Test
    @DisplayName("이용 정지된 회원을 관리자로 지정하려 하면 400 을 반환한다")
    void suspendedGrantRejected() {
        User suspended = saveUser("정지회원", UserRole.STUDENT);
        suspended.suspend();
        userRepository.saveAndFlush(suspended);

        changeRole(roleManagerToken, suspended.getId(), "ADMIN")
                .then()
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", Matchers.equalTo("SUSPENDED_ADMIN_GRANT_NOT_ALLOWED"));

        assertThat(userRepository.findById(suspended.getId()).orElseThrow().getRole()).isEqualTo(UserRole.STUDENT);
        assertThat(actionLogRepository.findAll()).isEmpty();
    }

    @Test
    @DisplayName("현재와 같은 역할로 바꾸면 204 를 반환하되 토큰 버전도 감사 로그도 카카오 연결도 그대로다")
    void sameRoleIsNoOp() {
        User target = saveUser("이미관리자", UserRole.ADMIN);
        linkKakao(target);

        changeRole(roleManagerToken, target.getId(), "ADMIN")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(userRepository.findById(target.getId()).orElseThrow().getTokenVersion())
                .isEqualTo(target.getTokenVersion());
        assertThat(actionLogRepository.findAll()).isEmpty();
        assertKakaoLinked(target);
    }

    @Test
    @DisplayName("존재하지 않는 회원의 역할을 바꾸려 하면 404 를 반환한다")
    void unknownUserNotFound() {
        changeRole(roleManagerToken, 999_999L, "ADMIN")
                .then().statusCode(HttpStatus.NOT_FOUND.value());
    }

    @Test
    @DisplayName("역할을 비워 보내면 400 을 반환한다")
    void nullRoleRejected() {
        User target = saveUser("역할누락", UserRole.STUDENT);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + roleManagerToken)
                .contentType("application/json")
                .body("{\"role\":null}")
                .when().patch("/api/v1/admin/users/{userId}/role", target.getId())
                .then().statusCode(HttpStatus.BAD_REQUEST.value());
    }

    private Response changeRole(String token, Long targetUserId, String role) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType("application/json")
                .body("{\"role\":\"%s\"}".formatted(role))
                .when().patch("/api/v1/admin/users/{userId}/role", targetUserId);
    }

    private void linkKakao(User user) {
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(user.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));
    }

    private void assertKakaoLinked(User user) {
        assertThat(userSocialAccountRepository.existsByUserIdAndProviderAndProviderUserId(
                user.getId(), SocialProvider.KAKAO, KAKAO_USER_ID)).isTrue();
    }

    private int storedKakaoUserIdCount() {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM user_social_account WHERE provider_user_id IS NOT NULL", Integer.class);
    }

    private String tokenFor(User user) {
        return jwtTokenProvider.createToken(user.getId(), user.getRole().name(), user.getTokenVersion());
    }

    private User saveUser(String name, UserRole role) {
        long unique = sequence.getAndIncrement();
        return userRepository.saveAndFlush(User.create(
                String.format("%010d", unique % 10_000_000_000L),
                name, "hashed", role, Grade.JUNIOR, College.IT_ENGINEERING, "컴퓨터공학",
                "010-" + String.format("%04d", unique % 10000) + "-0000",
                LocalDateTime.now()));
    }
}
