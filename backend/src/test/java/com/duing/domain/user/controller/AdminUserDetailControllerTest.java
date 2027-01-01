package com.duing.domain.user.controller;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.user.entity.AdminUserAction;
import com.duing.domain.user.entity.AdminUserActionLog;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.entity.UserSocialAccount;
import com.duing.domain.user.repository.AdminUserActionLogRepository;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.repository.UserSocialAccountRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import java.time.LocalDateTime;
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

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AdminUserDetailControllerTest extends IntegrationTestBase {

    // 본문에 없음을 문자열로 확인하므로 학번·전화번호·시각과 우연히 겹치지 않는 긴 값을 쓴다.
    private static final String KAKAO_USER_ID = "9173640528417";

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired AdminUserActionLogRepository actionLogRepository;
    @Autowired UserSocialAccountRepository userSocialAccountRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    private User adminUser;
    private String adminToken;
    private String studentToken;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        adminUser = saveUser("총동연관리자", UserRole.ADMIN);
        adminToken = tokenFor(adminUser);
        studentToken = tokenFor(saveUser("일반학생", UserRole.STUDENT));
    }

    @Test
    @DisplayName("회원 상세에 가입 정보·마스킹된 휴대폰·인증 여부·계정 상태가 담긴다")
    void detailContainsAccountInfo() {
        User target = saveUser("김도윤", UserRole.STUDENT);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.name", Matchers.equalTo("김도윤"))
                .body("data.status", Matchers.equalTo("ACTIVE"))
                .body("data.maskedPhone", Matchers.containsString("****"))
                .body("data.phoneVerified", Matchers.equalTo(false))
                .body("data.lastLoginAt", Matchers.nullValue())
                .body("data.adminNote", Matchers.nullValue())
                .body("data.adminNoteUpdatedAt", Matchers.nullValue())
                .body("data.adminNoteUpdatedBy", Matchers.nullValue());
    }

    @Test
    @DisplayName("회원 상세에 원본 휴대폰 번호는 담기지 않는다")
    void detailDoesNotExposeRawPhone() {
        User target = saveUser("박서준", UserRole.STUDENT);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data", Matchers.not(Matchers.hasKey("phone")))
                .body("data", Matchers.not(Matchers.hasKey("passwordHash")));
    }

    @Test
    @DisplayName("회원이 가입한 동아리가 역할·가입일과 함께 반환된다")
    void detailContainsJoinedClubs() {
        User target = saveUser("이하늘", UserRole.STUDENT);
        Club club = clubRepository.save(ClubFixture.academic("두잉코드"));
        clubMemberRepository.save(ClubMember.asLeader(club, target));

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.clubs.size()", Matchers.equalTo(1))
                .body("data.clubs[0].clubId", Matchers.equalTo(club.getId().intValue()))
                .body("data.clubs[0].clubName", Matchers.equalTo("두잉코드"))
                .body("data.clubs[0].role", Matchers.equalTo("LEADER"))
                .body("data.clubs[0].joinedAt", Matchers.notNullValue());
    }

    @Test
    @DisplayName("최근 운영 기록에 개인정보 열람(PHONE_VIEW)은 포함되지 않는다")
    void recentActionsExcludePhoneView() {
        User target = saveUser("정우진", UserRole.STUDENT);
        actionLogRepository.save(AdminUserActionLog.of(
                adminUser.getId(), target.getId(), AdminUserAction.PHONE_VIEW, null));
        actionLogRepository.save(AdminUserActionLog.of(
                adminUser.getId(), target.getId(), AdminUserAction.FORCE_LOGOUT, "기기 분실 신고"));

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.recentActions.size()", Matchers.equalTo(1))
                .body("data.recentActions[0].action", Matchers.equalTo("FORCE_LOGOUT"))
                // 작업자 이름과 사유는 타입이 같아 순서가 뒤바뀌어도 컴파일된다 — 둘 다 값을 넣어 자리를 고정한다.
                .body("data.recentActions[0].actorName", Matchers.equalTo("총동연관리자"))
                .body("data.recentActions[0].reason", Matchers.equalTo("기기 분실 신고"))
                .body("data.recentActions[0].at", Matchers.notNullValue());
    }

    @Test
    @DisplayName("메모 수정 시각·작업자는 최신 메모 수정 로그에서 파생된다")
    void adminNoteMetadataDerivedFromLog() {
        User target = saveUser("한지우", UserRole.STUDENT);
        actionLogRepository.save(AdminUserActionLog.of(
                adminUser.getId(), target.getId(), AdminUserAction.ADMIN_NOTE_UPDATED, null));

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.adminNoteUpdatedAt", Matchers.notNullValue())
                .body("data.adminNoteUpdatedBy", Matchers.equalTo("총동연관리자"));
    }

    @Test
    @DisplayName("조치 이력이 20건을 넘으면 가장 오래된 건이 잘리고 최신 20건만 최신순으로 반환된다")
    void recentActionsCappedAtTwentyNewestFirst() {
        User target = saveUser("오세린", UserRole.STUDENT);
        for (int order = 1; order <= 21; order++) {
            actionLogRepository.save(AdminUserActionLog.of(
                    adminUser.getId(), target.getId(), AdminUserAction.FORCE_LOGOUT, "조치 " + order));
        }

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.recentActions.size()", Matchers.equalTo(20))
                // 잘린 뒤에도 최신순이어야 한다 — 가장 오래된 "조치 1" 이 빠지고 21 → 2 가 남는다.
                .body("data.recentActions[0].reason", Matchers.equalTo("조치 21"))
                .body("data.recentActions[19].reason", Matchers.equalTo("조치 2"))
                .body("data.recentActions.reason", Matchers.not(Matchers.hasItem("조치 1")));
    }

    @Test
    @DisplayName("탈퇴한 회원을 조회하면 존재하지 않는 회원과 구분되지 않는 404 를 반환한다")
    void withdrawnUserIsIndistinguishableFromUnknownUser() {
        User withdrawn = saveUser("최윤서", UserRole.STUDENT);
        userRepository.delete(withdrawn);

        String unknownUserBody = RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", 999_999L)
                .then().statusCode(HttpStatus.NOT_FOUND.value())
                .extract().asString();

        // 상태코드만 같고 본문이 다르면 탈퇴 여부가 새어나간다 — 본문까지 같아야 존재가 은닉된다.
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", withdrawn.getId())
                .then()
                .statusCode(HttpStatus.NOT_FOUND.value())
                .body(Matchers.equalTo(unknownUserBody));
    }

    @Test
    @DisplayName("역할 관리자가 다른 회원을 보면 역할 변경 가능(roleChangeAllowed)이 true 다")
    void roleManagerSeesRoleChangeAllowedForOthers() {
        // setUp 의 adminUser 는 첫 저장 사용자(id 1)라 테스트 설정의 역할 관리자다.
        User target = saveUser("역할대상", UserRole.STUDENT);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.roleChangeAllowed", Matchers.equalTo(true));
    }

    @Test
    @DisplayName("역할 관리자가 자기 자신을 보면 roleChangeAllowed 가 false 다")
    void roleManagerSeesRoleChangeNotAllowedForSelf() {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", adminUser.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.roleChangeAllowed", Matchers.equalTo(false));
    }

    @Test
    @DisplayName("역할 관리자가 아닌 관리자가 보면 roleChangeAllowed 가 false 다")
    void otherAdminSeesRoleChangeNotAllowed() {
        User otherAdmin = saveUser("다른관리자", UserRole.ADMIN);
        User target = saveUser("역할대상", UserRole.STUDENT);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenFor(otherAdmin))
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.roleChangeAllowed", Matchers.equalTo(false));
    }

    @Test
    @DisplayName("카카오 로그인을 연결한 회원은 kakaoLinked 가 true 이고 카카오 회원번호는 담기지 않는다")
    void linkedMemberIsShownAsKakaoLinkedWithoutKakaoUserId() {
        User target = saveUser("카카오연결", UserRole.STUDENT);
        linkKakao(target);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.kakaoLinked", Matchers.equalTo(true))
                .body(Matchers.not(Matchers.containsString(KAKAO_USER_ID)));
    }

    @Test
    @DisplayName("카카오 로그인을 연결한 적 없는 회원은 kakaoLinked 가 false 다")
    void neverLinkedMemberIsNotKakaoLinked() {
        // 다른 회원의 연결이 이 회원의 값으로 새지 않는지도 함께 본다.
        linkKakao(adminUser);
        User target = saveUser("카카오미연결", UserRole.STUDENT);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.kakaoLinked", Matchers.equalTo(false));
    }

    @Test
    @DisplayName("카카오 로그인을 연결했다가 해제한 회원은 kakaoLinked 가 false 다")
    void unlinkedMemberIsNotKakaoLinked() {
        User target = saveUser("카카오해제", UserRole.STUDENT);
        linkKakao(target);
        userSocialAccountRepository.unlink(target.getId(), SocialProvider.KAKAO);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", target.getId())
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.kakaoLinked", Matchers.equalTo(false));
    }

    @Test
    @DisplayName("STUDENT 가 회원 상세를 조회하면 403 을 반환한다")
    void studentGetsForbidden() {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken)
                .when().get("/api/v1/admin/users/{userId}", adminUser.getId())
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("존재하지 않는 회원을 조회하면 404 를 반환한다")
    void unknownUserReturnsNotFound() {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get("/api/v1/admin/users/{userId}", 999_999L)
                .then().statusCode(HttpStatus.NOT_FOUND.value());
    }

    private String tokenFor(User user) {
        return jwtTokenProvider.createToken(user.getId(), user.getRole().name(), user.getTokenVersion());
    }

    private void linkKakao(User member) {
        userSocialAccountRepository.saveAndFlush(
                UserSocialAccount.link(member.getId(), SocialProvider.KAKAO, KAKAO_USER_ID));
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
