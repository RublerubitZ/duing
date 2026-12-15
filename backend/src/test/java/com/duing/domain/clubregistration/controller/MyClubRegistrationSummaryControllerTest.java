package com.duing.domain.clubregistration.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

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
import com.duing.global.time.TimeMapper;
import io.restassured.RestAssured;
import io.restassured.path.json.JsonPath;
import io.restassured.response.ValidatableResponse;
import java.sql.Timestamp;
import java.time.Instant;
import java.time.LocalDateTime;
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
class MyClubRegistrationSummaryControllerTest extends IntegrationTestBase {

    @LocalServerPort int port;
    @Autowired UserRepository userRepository;
    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubService clubService;
    @Autowired ClubClosureService clubClosureService;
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
    @DisplayName("신청한 적이 없으면 200 과 null 을 받는다")
    void noRegistrationIsNull() {
        getSummary().statusCode(HttpStatus.OK.value()).body("data", nullValue());
    }

    @Test
    @DisplayName("심사 중인 신청은 동아리 이름·상태·제출 시각을 Instant 로 돌려주고 명단은 싣지 않는다")
    void pendingRegistrationSummary() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", "20261001", 25).toCommand(requester.getId()));

        JsonPath body = getSummary().statusCode(HttpStatus.OK.value()).extract().jsonPath();

        assertThat(body.getLong("data.clubId")).isEqualTo(clubId);
        assertThat(body.getString("data.clubName")).isEqualTo("두잉개발회");
        assertThat(body.getBoolean("data.centralClub")).isTrue();
        assertThat(body.getString("data.status")).isEqualTo("PENDING_APPROVAL");
        assertThat(body.getString("data.rejectionReason")).isNull();
        assertThat(body.getString("data.reviewedAt")).isNull();
        assertThat(body.getMap("data")).doesNotContainKeys("members", "advisor");
        Timestamp createdAt = jdbcTemplate.queryForObject(
                "SELECT created_at FROM club_registration WHERE club_id = ?", Timestamp.class, clubId);
        assertThat(Instant.parse(body.getString("data.submittedAt")))
                .isEqualTo(TimeMapper.systemWallClockToInstant(createdAt.toLocalDateTime()));
        assertThat(body.getLong("data.registrationId")).isEqualTo(jdbcTemplate.queryForObject(
                "SELECT id FROM club_registration WHERE club_id = ?", Long.class, clubId));
    }

    @Test
    @DisplayName("반려된 신청은 반려 사유를, 심사 시각이 있으면 그 시각을 Instant 로 돌려준다")
    void rejectedRegistrationSummary() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.REJECTED, "회칙 보완 필요", admin.getId()));
        LocalDateTime reviewedAt = LocalDateTime.of(2026, 12, 20, 10, 0);
        jdbcTemplate.update("UPDATE club_registration SET reviewed_at = ? WHERE club_id = ?",
                Timestamp.valueOf(reviewedAt), clubId);

        getSummary()
                .body("data.status", equalTo("REJECTED"))
                .body("data.rejectionReason", equalTo("회칙 보완 필요"))
                .body("data.centralClub", equalTo(false))
                .body("data.reviewedAt", equalTo(TimeMapper.systemWallClockToInstant(reviewedAt).toString()));
    }

    @Test
    @DisplayName("다시 신청하면 취소된 앞 건이 아니라 새 신청을 돌려준다")
    void resubmissionShowsNewRegistration() {
        Long rejectedClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        clubService.updateStatus(new UpdateClubStatusCommand(
                rejectedClubId, ClubStatus.REJECTED, "회칙 보완 필요", admin.getId()));
        Long newClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 8).toCommand(requester.getId()));

        getSummary().body("data.clubId", equalTo(newClubId.intValue()))
                .body("data.status", equalTo("PENDING_APPROVAL"));
    }

    @Test
    @DisplayName("승인된 신청 뒤에 새 신청을 내면 가장 최근 신청을 돌려준다")
    void latestRegistrationWins() {
        Long approvedClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        clubService.updateStatus(new UpdateClubStatusCommand(approvedClubId, ClubStatus.ACTIVE, null, admin.getId()));
        getSummary().body("data.status", equalTo("ACTIVE"));

        Long newClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("두번째밴드", 5).toCommand(requester.getId()));

        getSummary().body("data.clubId", equalTo(newClubId.intValue()));
    }

    @Test
    @DisplayName("총동연이 반려 동아리를 폐쇄했으면 신청이 없는 것으로 본다")
    void adminClosedRegistrationIsNull() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.REJECTED, "회칙 보완 필요", admin.getId()));
        clubClosureService.close(new CloseClubCommand(clubId, admin.getId(), "정리"));

        getSummary().statusCode(HttpStatus.OK.value()).body("data", nullValue());
    }

    @Test
    @DisplayName("로그인하지 않으면 401 이다")
    void anonymousIsUnauthorized() {
        RestAssured.given().when().get("/api/v1/me/club-registration")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    private ValidatableResponse getSummary() {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtTokenProvider.createToken(
                        requester.getId(), requester.getRole().name(), requester.getTokenVersion()))
                .when().get("/api/v1/me/club-registration")
                .then();
    }
}
