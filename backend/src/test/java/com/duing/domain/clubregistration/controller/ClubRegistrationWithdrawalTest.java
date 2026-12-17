package com.duing.domain.clubregistration.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.service.ClubService;
import com.duing.domain.club.service.dto.command.UpdateClubStatusCommand;
import com.duing.domain.clubregistration.service.ClubRegistrationService;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ClubRegistrationWithdrawalTest extends IntegrationTestBase {

    @LocalServerPort int port;
    @Autowired UserRepository userRepository;
    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubService clubService;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;

    private User requester;
    private User admin;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        requester = userRepository.save(ClubRegistrationFixture.student("20261001"));
        admin = userRepository.save(UserFixture.admin());
    }

    @Test
    @DisplayName("심사 중인 신청만 가진 학생이 탈퇴하면 신청이 자동 취소되고 탈퇴가 끝나며 같은 토큰은 401 이 된다")
    void pendingRegistrationIsCancelledOnWithdrawal() {
        Long clubId = submitCollege("공대밴드");
        String token = token();

        RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .when().delete("/api/v1/users/me")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NOT NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM club WHERE id = ?",
                Boolean.class, clubId)).isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM users WHERE id = ?",
                Boolean.class, requester.getId())).isTrue();
        RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .when().get("/api/v1/users/me")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    @Test
    @DisplayName("반려된 신청만 가진 학생도 탈퇴하면 신청이 자동 취소된다")
    void rejectedRegistrationIsCancelledOnWithdrawal() {
        Long clubId = submitCollege("공대밴드");
        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.REJECTED, "회칙 보완 필요", admin.getId()));

        RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token())
                .when().delete("/api/v1/users/me")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NOT NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isTrue();
    }

    @ParameterizedTest
    @EnumSource(value = ClubStatus.class, names = {"ACTIVE", "INACTIVE"})
    @DisplayName("승인된(운영·운영 중단) 신청의 회장은 자동 취소를 건너뛰고 회장 검사로 409 가 나며 아무것도 바뀌지 않는다")
    void approvedRegistrationBlocksWithdrawal(ClubStatus approvedStatus) {
        Long clubId = submitCollege("공대밴드");
        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.ACTIVE, null, admin.getId()));
        if (approvedStatus == ClubStatus.INACTIVE) {
            clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.INACTIVE, null, admin.getId()));
        }

        RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token())
                .when().delete("/api/v1/users/me")
                .then().statusCode(HttpStatus.CONFLICT.value())
                .body("message", equalTo("동아리 회장은 회장직을 인계한 뒤 탈퇴할 수 있습니다."));

        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NULL FROM users WHERE id = ?",
                Boolean.class, requester.getId())).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ? AND deleted_at IS NULL",
                String.class, clubId)).isEqualTo(approvedStatus.name());
    }

    @Test
    @DisplayName("승인된 동아리 회장이 새 신청을 둔 채 탈퇴하면 자동 취소가 돌았어도 회장 검사 409 로 전체가 롤백된다")
    void autoCancelRollsBackWhenLeaderCheckFails() {
        Long approvedClubId = submitCollege("공대밴드");
        clubService.updateStatus(new UpdateClubStatusCommand(approvedClubId, ClubStatus.ACTIVE, null, admin.getId()));
        Long pendingClubId = submitCollege("두번째밴드");

        RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token())
                .when().delete("/api/v1/users/me")
                .then().statusCode(HttpStatus.CONFLICT.value())
                .body("message", equalTo("동아리 회장은 회장직을 인계한 뒤 탈퇴할 수 있습니다."));

        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NULL FROM users WHERE id = ?",
                Boolean.class, requester.getId())).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?", Boolean.class, pendingClubId))
                .isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ? AND deleted_at IS NULL",
                String.class, pendingClubId)).isEqualTo("PENDING_APPROVAL");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member WHERE club_id = ? AND user_id = ? AND role = 'LEADER'"
                        + " AND deleted_at IS NULL",
                Integer.class, pendingClubId, requester.getId())).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_audit_event WHERE club_id = ? AND event_type = 'CLUB_CLOSED'",
                Integer.class, pendingClubId)).isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ? AND deleted_at IS NULL",
                String.class, approvedClubId)).isEqualTo("ACTIVE");
    }

    private Long submitCollege(String clubName) {
        return clubRegistrationService.submit(
                ClubRegistrationFixture.college(clubName, 7).toCommand(requester.getId()));
    }

    private String token() {
        return jwtTokenProvider.createToken(requester.getId(), requester.getRole().name(), requester.getTokenVersion());
    }
}
