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
import com.duing.global.monitoring.event.ClubClosedEvent;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@RecordApplicationEvents
class MyClubRegistrationCancelControllerTest extends IntegrationTestBase {

    @LocalServerPort int port;
    @Autowired UserRepository userRepository;
    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubService clubService;
    @Autowired ClubClosureService clubClosureService;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired ApplicationEvents applicationEvents;

    private User requester;
    private User admin;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        requester = userRepository.save(ClubRegistrationFixture.student("20261001"));
        admin = userRepository.save(UserFixture.admin());
    }

    @Test
    @DisplayName("심사 중인 신청을 취소하면 204 이고 취소 시각이 남으며 동아리·회원 행이 지워지고 요약은 null 이 된다")
    void pendingRegistrationIsCancelled() {
        Long clubId = submitCollege("공대밴드");

        cancel().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NOT NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM club WHERE id = ?",
                Boolean.class, clubId)).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member WHERE club_id = ? AND deleted_at IS NULL", Integer.class, clubId))
                .isZero();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member_history WHERE club_id = ? AND event_type = 'REMOVED'",
                Integer.class, clubId)).isEqualTo(1);
        getSummary().body("data", nullValue());
    }

    @Test
    @DisplayName("반려된 신청도 취소할 수 있다")
    void rejectedRegistrationIsCancelled() {
        Long clubId = submitCollege("공대밴드");
        changeStatus(clubId, ClubStatus.REJECTED);

        cancel().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM club WHERE id = ?",
                Boolean.class, clubId)).isTrue();
    }

    @Test
    @DisplayName("승인되거나 운영 중단된 신청은 409 이고 아무것도 바뀌지 않는다")
    void approvedRegistrationCannotBeCancelled() {
        Long clubId = submitCollege("공대밴드");
        changeStatus(clubId, ClubStatus.ACTIVE);

        cancel().statusCode(HttpStatus.CONFLICT.value())
                .body("message", equalTo("이미 승인된 동아리 등록 신청은 취소할 수 없습니다."));

        changeStatus(clubId, ClubStatus.INACTIVE);
        cancel().statusCode(HttpStatus.CONFLICT.value());

        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isTrue();
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NULL FROM club WHERE id = ?",
                Boolean.class, clubId)).isTrue();
    }

    @Test
    @DisplayName("앞선 신청이 승인된 학생이 새 신청을 취소하면 204 이고 다시 취소하면 승인된 신청을 보고 409 이며 요약은 승인된 동아리다")
    void cancellingNewRegistrationFallsBackToApprovedOne() {
        Long approvedClubId = submitCollege("공대밴드");
        changeStatus(approvedClubId, ClubStatus.ACTIVE);
        Long newClubId = submitCollege("두번째밴드");

        cancel().statusCode(HttpStatus.NO_CONTENT.value());
        cancel().statusCode(HttpStatus.CONFLICT.value())
                .body("message", equalTo("이미 승인된 동아리 등록 신청은 취소할 수 없습니다."));

        getSummary().statusCode(HttpStatus.OK.value())
                .body("data.clubId", equalTo(approvedClubId.intValue()))
                .body("data.status", equalTo("ACTIVE"));
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NOT NULL FROM club_registration WHERE club_id = ?", Boolean.class, newClubId))
                .isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?", Boolean.class, approvedClubId))
                .isTrue();
    }

    @Test
    @DisplayName("신청이 없으면 404 이다")
    void noRegistrationIsNotFound() {
        cancel().statusCode(HttpStatus.NOT_FOUND.value())
                .body("message", equalTo("동아리 등록 신청을 찾을 수 없습니다."));
    }

    @Test
    @DisplayName("이미 취소한 신청을 다시 취소하면 404 이고 취소는 한 번만 남는다")
    void secondCancellationIsNotFound() {
        Long clubId = submitCollege("공대밴드");
        cancel().statusCode(HttpStatus.NO_CONTENT.value());

        cancel().statusCode(HttpStatus.NOT_FOUND.value())
                .body("message", equalTo("동아리 등록 신청을 찾을 수 없습니다."));

        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_audit_event WHERE club_id = ? AND event_type = 'CLUB_CLOSED'",
                Integer.class, clubId)).isEqualTo(1);
    }

    @Test
    @DisplayName("다른 학생의 열린 신청은 내 요약에 보이지 않고 내 취소로 지워지지 않는다(404)")
    void otherStudentsRegistrationIsIsolated() {
        User otherStudent = userRepository.save(ClubRegistrationFixture.student("20261002"));
        Long otherClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("남의밴드", 7).toCommand(otherStudent.getId()));

        getSummary().statusCode(HttpStatus.OK.value()).body("data", nullValue());
        cancel().statusCode(HttpStatus.NOT_FOUND.value())
                .body("message", equalTo("동아리 등록 신청을 찾을 수 없습니다."));

        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ? AND deleted_at IS NULL",
                String.class, otherClubId)).isEqualTo("PENDING_APPROVAL");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?", Boolean.class, otherClubId))
                .isTrue();
    }

    @Test
    @DisplayName("총동연이 반려 동아리를 폐쇄했으면 취소할 신청이 없어 404 이다")
    void adminClosedRegistrationIsNotFound() {
        Long clubId = submitCollege("공대밴드");
        changeStatus(clubId, ClubStatus.REJECTED);
        clubClosureService.close(new CloseClubCommand(clubId, admin.getId(), "정리"));

        cancel().statusCode(HttpStatus.NOT_FOUND.value());
    }

    @Test
    @DisplayName("신청을 취소하면 회장 행도 지워져 바로 탈퇴할 수 있다")
    void cancelledRequesterCanWithdraw() {
        submitCollege("공대밴드");

        cancel().statusCode(HttpStatus.NO_CONTENT.value());

        RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token())
                .when().delete("/api/v1/users/me")
                .then().statusCode(HttpStatus.NO_CONTENT.value());
    }

    @Test
    @DisplayName("학생 취소는 운영 Slack 폐쇄 알림 이벤트를 발행하지 않는다")
    void cancellationDoesNotPublishClubClosedEvent() {
        submitCollege("공대밴드");

        clubRegistrationService.cancelMine(requester.getId());

        assertThat(applicationEvents.stream(ClubClosedEvent.class)).isEmpty();
    }

    @Test
    @DisplayName("로그인하지 않으면 401 이다")
    void anonymousIsUnauthorized() {
        RestAssured.given().when().delete("/api/v1/me/club-registration")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    private Long submitCollege(String clubName) {
        return clubRegistrationService.submit(
                ClubRegistrationFixture.college(clubName, 7).toCommand(requester.getId()));
    }

    private void changeStatus(Long clubId, ClubStatus status) {
        String reason = status == ClubStatus.REJECTED ? "회칙 보완 필요" : null;
        clubService.updateStatus(new UpdateClubStatusCommand(clubId, status, reason, admin.getId()));
    }

    private String token() {
        return jwtTokenProvider.createToken(requester.getId(), requester.getRole().name(), requester.getTokenVersion());
    }

    private ValidatableResponse cancel() {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token())
                .when().delete("/api/v1/me/club-registration")
                .then();
    }

    private ValidatableResponse getSummary() {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token())
                .when().get("/api/v1/me/club-registration")
                .then();
    }
}
