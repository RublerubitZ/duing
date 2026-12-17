package com.duing.domain.club.controller;

import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.nullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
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

/** 총동연 동아리 목록의 학생 신청 표시(동아리 등록 신청 스펙 §7-2) — 신청 당시 회원 수만 싣고 복호화하지 않는다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AdminClubsListRegistrationControllerTest extends IntegrationTestBase {

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;

    private String adminToken;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        adminToken = tokenOf(userRepository.save(UserFixture.admin()));
    }

    @Test
    @DisplayName("학생이 신청한 동아리 행에는 신청 당시 회원 수가 registration 으로, 총동연이 만든 동아리 행에는 null 이 실린다")
    void studentRowsCarryRegistrationMemberCount() {
        User centralRequester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        User collegeRequester = userRepository.save(ClubRegistrationFixture.student("20260002"));
        submit(centralRequester, ClubRegistrationFixture.central("목록표시중앙", centralRequester.getStudentId(), 25).toRequestBody());
        submit(collegeRequester, ClubRegistrationFixture.college("목록표시단과대", 12).toRequestBody());
        clubRepository.save(ClubFixture.academic("목록표시총동연"));

        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when()
                    .get("/api/v1/admin/clubs?size=100&keyword=목록표시")
                .then()
                    .statusCode(HttpStatus.OK.value())
                    .body("data.totalElements", equalTo(3))
                    .body("data.content.size()", equalTo(3))
                    .body("data.content.find { it.name == '목록표시중앙' }.registration.memberCount", equalTo(25))
                    .body("data.content.find { it.name == '목록표시단과대' }.registration.memberCount", equalTo(12))
                    .body("data.content.find { it.name == '목록표시총동연' }", hasKey("registration"))
                    .body("data.content.find { it.name == '목록표시총동연' }.registration", nullValue());
    }

    @Test
    @DisplayName("승인된 학생 신청 동아리도 registration 을 그대로 싣는다 — 배지 표시 여부는 화면이 상태로 정한다")
    void approvedStudentRowKeepsRegistration() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.college("목록승인단과대", 30).toRequestBody());
        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                    .body(Map.of("status", "ACTIVE"))
                .when()
                    .patch("/api/v1/admin/clubs/{clubId}/status", clubId)
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when()
                    .get("/api/v1/admin/clubs?size=100&status=ACTIVE&keyword=목록승인단과대")
                .then()
                    .statusCode(HttpStatus.OK.value())
                    .body("data.content[0].registration.memberCount", equalTo(30));
    }

    @Test
    @DisplayName("반려된 학생 신청 동아리도 registration 에 신청 당시 회원 수를 싣는다")
    void rejectedStudentRowKeepsRegistration() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.college("목록반려단과대", 17).toRequestBody());
        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                    .body(Map.of("status", "REJECTED", "rejectionReason", "회원 수를 다시 확인해 주세요"))
                .when()
                    .patch("/api/v1/admin/clubs/{clubId}/status", clubId)
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when()
                    .get("/api/v1/admin/clubs?size=100&status=REJECTED&keyword=목록반려단과대")
                .then()
                    .statusCode(HttpStatus.OK.value())
                    .body("data.totalElements", equalTo(1))
                    .body("data.content[0].status", equalTo("REJECTED"))
                    .body("data.content[0].registration.memberCount", equalTo(17));
    }

    private Long submit(User requester, Map<String, Object> body) {
        Number clubId = RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOf(requester))
                    .contentType(ContentType.JSON)
                    .body(body)
                .when()
                    .post("/api/v1/club-registrations")
                .then()
                    .statusCode(HttpStatus.CREATED.value())
                    .extract().path("data.clubId");
        return clubId.longValue();
    }

    private String tokenOf(User user) {
        return jwtTokenProvider.createToken(user.getId(), user.getRole().name());
    }
}
