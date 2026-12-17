package com.duing.domain.clubregistration.controller;

import static org.hamcrest.Matchers.equalTo;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.service.ClubClosureService;
import com.duing.domain.club.service.ClubService;
import com.duing.domain.club.service.dto.command.CloseClubCommand;
import com.duing.domain.club.service.dto.command.UpdateClubStatusCommand;
import com.duing.domain.clubregistration.service.ClubRegistrationService;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.response.ValidatableResponse;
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
class ClubRegistrationNameAvailabilityControllerTest extends IntegrationTestBase {

    @LocalServerPort int port;
    @Autowired UserRepository userRepository;
    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubService clubService;
    @Autowired ClubClosureService clubClosureService;
    @Autowired JwtTokenProvider jwtTokenProvider;

    private User requester;
    private User otherStudent;
    private User admin;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        requester = userRepository.save(ClubRegistrationFixture.student("20261001"));
        otherStudent = userRepository.save(ClubRegistrationFixture.student("20261002"));
        admin = userRepository.save(UserFixture.admin());
    }

    @Test
    @DisplayName("아무 동아리도 쓰지 않는 이름이면 사용 가능하다")
    void freeNameIsAvailable() {
        check("공대밴드").statusCode(HttpStatus.OK.value()).body("data.available", equalTo(true));
    }

    @Test
    @DisplayName("다른 학생의 승인 대기·반려 동아리 이름은 사용할 수 없다")
    void othersPendingOrRejectedNameIsUnavailable() {
        clubRegistrationService.submit(ClubRegistrationFixture.college("대기밴드", 7).toCommand(otherStudent.getId()));
        check("대기밴드").body("data.available", equalTo(false));

        User thirdStudent = userRepository.save(ClubRegistrationFixture.student("20261003"));
        Long rejectedClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("반려밴드", 7).toCommand(thirdStudent.getId()));
        reject(rejectedClubId);
        check("반려밴드").body("data.available", equalTo(false));
    }

    @Test
    @DisplayName("내 열린 반려 신청의 이름은 다시 신청 때 풀리므로 사용 가능하고, 내 승인 대기 신청 이름은 아니다")
    void ownRejectedNameIsAvailableButPendingIsNot() {
        Long ownClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        check("공대밴드").body("data.available", equalTo(false));

        reject(ownClubId);

        check("공대밴드").body("data.available", equalTo(true));
        check("다른이름").body("data.available", equalTo(true));

        // 내 반려 신청이 있어도 그 이름이 아닌, 남이 쓰는 이름은 풀리지 않는다(이름 같음 필터).
        clubRegistrationService.submit(ClubRegistrationFixture.college("대기밴드", 7).toCommand(otherStudent.getId()));
        check("대기밴드").body("data.available", equalTo(false));
    }

    @Test
    @DisplayName("이름 앞뒤 공백은 제출과 같이 떼고 비교한다")
    void surroundingWhitespaceIsStripped() {
        clubRegistrationService.submit(ClubRegistrationFixture.college("대기밴드", 7).toCommand(otherStudent.getId()));

        check("  대기밴드  ").body("data.available", equalTo(false));
    }

    @Test
    @DisplayName("빈 이름이나 100자를 넘는 이름은 400 이다")
    void blankOrTooLongNameIsBadRequest() {
        check("   ").statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("동아리 이름을 입력해 주세요."));
        check("가".repeat(101)).statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("동아리 이름은 100자 이하여야 합니다."));
    }

    @Test
    @DisplayName("이름 안에 줄바꿈(%0A)이나 NUL(%00)이 있으면 500 이 아니라 400 이다")
    void controlCharacterInNameIsBadRequest() {
        check("공대\n밴드").statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("동아리 이름에 줄바꿈이나 제어 문자를 넣을 수 없습니다."));
        check("공대\u0000밴드").statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("동아리 이름에 줄바꿈이나 제어 문자를 넣을 수 없습니다."));
    }

    @Test
    @DisplayName("폐쇄(삭제)된 동아리의 이름은 사용 가능하다")
    void closedClubNameIsAvailable() {
        Long rejectedClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("폐쇄밴드", 7).toCommand(otherStudent.getId()));
        reject(rejectedClubId);
        clubClosureService.close(new CloseClubCommand(rejectedClubId, admin.getId(), "정리"));

        check("폐쇄밴드").body("data.available", equalTo(true));
    }

    @Test
    @DisplayName("로그인하지 않으면 401 이다")
    void anonymousIsUnauthorized() {
        RestAssured.given().queryParam("name", "공대밴드")
                .when().get("/api/v1/club-registrations/name-availability")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    private void reject(Long clubId) {
        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.REJECTED, "회칙 보완 필요", admin.getId()));
    }

    private ValidatableResponse check(String name) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtTokenProvider.createToken(
                        requester.getId(), requester.getRole().name(), requester.getTokenVersion()))
                .queryParam("name", name)
                .when().get("/api/v1/club-registrations/name-availability")
                .then();
    }
}
