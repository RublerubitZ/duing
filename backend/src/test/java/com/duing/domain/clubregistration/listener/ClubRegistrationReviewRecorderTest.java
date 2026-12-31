package com.duing.domain.clubregistration.listener;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.not;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.Mockito.doThrow;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.ClubService;
import com.duing.domain.club.service.dto.command.UpdateClubStatusCommand;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubregistration.event.ClubRegistrationResult;
import com.duing.domain.clubregistration.event.ClubRegistrationReviewedEvent;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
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
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.test.context.event.RecordApplicationEvents;

/**
 * 총동연 상태 변경 → 학생 신청 자료의 심사 시각 기록(스펙 §7-2). 상태 변경은 테스트 스레드에서 서비스를 직접 불러
 * {@code @RecordApplicationEvents}(테스트 스레드 ThreadLocal)가 심사 결과 이벤트를 받게 한다. 신청은 실제 제출 API 로 만든다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@RecordApplicationEvents
class ClubRegistrationReviewRecorderTest extends IntegrationTestBase {

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired ClubService clubService;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired ApplicationEvents applicationEvents;
    // 신청 자료 잠금 실패를 주입할 때만 스텁한다. 스텁하지 않으면 실제 저장소에 위임하고, 스텁은 테스트마다 초기화된다.
    @MockitoSpyBean ClubRegistrationRepository clubRegistrationRepository;

    private User admin;
    private User requester;
    private String requesterToken;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        admin = userRepository.save(UserFixture.admin());
        requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        requesterToken = jwtTokenProvider.createToken(requester.getId(), requester.getRole().name());
    }

    @Test
    @DisplayName("학생 신청 동아리를 승인하면 심사 시각이 기록되고 승인 결과 이벤트가 한 번 나간다")
    void approvalRecordsReviewedAtAndPublishesApprovedEvent() {
        Long clubId = submit(ClubRegistrationFixture.college("심사기록승인", 12).toRequestBody());

        changeStatus(clubId, ClubStatus.ACTIVE, null);

        LocalDateTime reviewedAt = reviewedAtOf(clubId);
        assertThat(reviewedAt).isNotNull();
        List<ClubRegistrationReviewedEvent> events = applicationEvents.stream(ClubRegistrationReviewedEvent.class).toList();
        assertThat(events).hasSize(1);
        ClubRegistrationReviewedEvent event = events.get(0);
        assertThat(event.result()).isEqualTo(ClubRegistrationResult.APPROVED);
        assertThat(event.registrationId()).isEqualTo(registrationIdOf(clubId));
        assertThat(event.clubId()).isEqualTo(clubId);
        assertThat(event.requesterId()).isEqualTo(requester.getId());
        assertThat(event.clubName()).isEqualTo("심사기록승인");
        assertThat(event.reviewedAt()).isCloseTo(reviewedAt, within(1, ChronoUnit.MILLIS));
    }

    @Test
    @DisplayName("학생 신청 동아리를 반려하면 심사 시각이 기록되고 반려 결과 이벤트가 나간다")
    void rejectionRecordsReviewedAtAndPublishesRejectedEvent() {
        Long clubId = submit(ClubRegistrationFixture.college("심사기록반려", 12).toRequestBody());

        changeStatus(clubId, ClubStatus.REJECTED, "회원 수를 다시 확인해 주세요");

        assertThat(reviewedAtOf(clubId)).isNotNull();
        assertThat(applicationEvents.stream(ClubRegistrationReviewedEvent.class))
                .singleElement()
                .extracting(ClubRegistrationReviewedEvent::result)
                .isEqualTo(ClubRegistrationResult.REJECTED);
    }

    @Test
    @DisplayName("반려한 학생 신청을 재심사로 승인 대기에 되돌리면 심사 시각이 지워지고 결과 이벤트는 나가지 않는다")
    void returningToPendingClearsReviewedAt() {
        Long clubId = submit(ClubRegistrationFixture.college("심사기록재심사", 12).toRequestBody());
        changeStatus(clubId, ClubStatus.REJECTED, "회원 수를 다시 확인해 주세요");
        assertThat(reviewedAtOf(clubId)).isNotNull();
        applicationEvents.clear();

        changeStatus(clubId, ClubStatus.PENDING_APPROVAL, null);

        assertThat(reviewedAtOf(clubId)).isNull();
        assertThat(applicationEvents.stream(ClubRegistrationReviewedEvent.class)).isEmpty();
    }

    @Test
    @DisplayName("반려 → 재심사 → 승인이면 처음 반려보다 늦은 새 심사 시각이 기록되고 승인 결과 이벤트가 다시 나간다")
    void reapprovalAfterReReviewRecordsNewReviewedAt() {
        Long clubId = submit(ClubRegistrationFixture.college("심사기록재승인", 12).toRequestBody());
        changeStatus(clubId, ClubStatus.REJECTED, "회원 수를 다시 확인해 주세요");
        LocalDateTime rejectedAt = reviewedAtOf(clubId);
        assertThat(rejectedAt).isNotNull();
        changeStatus(clubId, ClubStatus.PENDING_APPROVAL, null);
        applicationEvents.clear();

        changeStatus(clubId, ClubStatus.ACTIVE, null);

        LocalDateTime approvedAt = reviewedAtOf(clubId);
        assertThat(approvedAt).isNotNull().isAfter(rejectedAt);
        assertThat(applicationEvents.stream(ClubRegistrationReviewedEvent.class))
                .singleElement()
                .satisfies(event -> {
                    assertThat(event.result()).isEqualTo(ClubRegistrationResult.APPROVED);
                    assertThat(event.reviewedAt()).isCloseTo(approvedAt, within(1, ChronoUnit.MILLIS));
                });
    }

    @Test
    @DisplayName("심사 시각 기록이 실패하면 상태 변경도 같은 트랜잭션에서 함께 롤백된다 — 승인 대기·심사 시각 없음이 그대로다")
    void recorderFailureRollsBackStatusChange() {
        Long clubId = submit(ClubRegistrationFixture.college("심사기록롤백", 12).toRequestBody());
        doThrow(new IllegalStateException("주입된 신청 자료 잠금 실패"))
                .when(clubRegistrationRepository).findByClubIdForUpdate(anyLong());

        assertThatThrownBy(() -> changeStatus(clubId, ClubStatus.ACTIVE, null))
                .isInstanceOf(IllegalStateException.class);

        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ?", String.class, clubId))
                .isEqualTo(ClubStatus.PENDING_APPROVAL.name());
        assertThat(reviewedAtOf(clubId)).isNull();
        assertThat(applicationEvents.stream(ClubRegistrationReviewedEvent.class)).isEmpty();
    }

    @Test
    @DisplayName("승인 뒤 운영 중단·재개는 심사 시각을 바꾸지 않고 결과 이벤트도 내지 않는다")
    void deactivationAndReactivationKeepReviewedAt() {
        Long clubId = submit(ClubRegistrationFixture.college("심사기록재개", 12).toRequestBody());
        changeStatus(clubId, ClubStatus.ACTIVE, null);
        LocalDateTime approvedAt = reviewedAtOf(clubId);
        assertThat(approvedAt).isNotNull();
        applicationEvents.clear();

        changeStatus(clubId, ClubStatus.INACTIVE, null);
        changeStatus(clubId, ClubStatus.ACTIVE, null);

        assertThat(reviewedAtOf(clubId)).isEqualTo(approvedAt);
        assertThat(applicationEvents.stream(ClubRegistrationReviewedEvent.class)).isEmpty();
    }

    @Test
    @DisplayName("총동연이 직접 만든 동아리는 신청 자료가 없어도 승인이 그대로 성공하고 결과 이벤트가 없다")
    void adminCreatedClubApprovesWithoutRegistration() {
        Club club = clubRepository.save(ClubFixture.academic("총동연생성동아리"));
        clubMemberRepository.save(ClubMember.asLeader(club, userRepository.save(UserFixture.unique())));

        changeStatus(club.getId(), ClubStatus.ACTIVE, null);

        assertThat(clubRepository.findById(club.getId()).orElseThrow().getStatus()).isEqualTo(ClubStatus.ACTIVE);
        assertThat(applicationEvents.stream(ClubRegistrationReviewedEvent.class)).isEmpty();
    }

    @Test
    @DisplayName("승인되면 신청자가 곧바로 운영 콘솔 목록에서 그 동아리를 본다 — 승인 전에는 보이지 않는다")
    void approvedRequesterSeesClubInConsole() {
        Long clubId = submit(ClubRegistrationFixture.college("심사기록콘솔", 12).toRequestBody());
        managedClubs().body("data.clubId", not(hasItem(clubId.intValue())));

        changeStatus(clubId, ClubStatus.ACTIVE, null);

        managedClubs().body("data.clubId", hasItem(clubId.intValue()));
    }

    private io.restassured.response.ValidatableResponse managedClubs() {
        return RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + requesterToken)
                .when()
                    .get("/api/v1/leader/clubs/me/managed")
                .then()
                    .statusCode(HttpStatus.OK.value());
    }

    private Long submit(Map<String, Object> body) {
        Number clubId = RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + requesterToken)
                    .contentType(ContentType.JSON)
                    .body(body)
                .when()
                    .post("/api/v1/club-registrations")
                .then()
                    .statusCode(HttpStatus.CREATED.value())
                    .extract().path("data.clubId");
        return clubId.longValue();
    }

    private void changeStatus(Long clubId, ClubStatus status, String rejectionReason) {
        clubService.updateStatus(new UpdateClubStatusCommand(clubId, status, rejectionReason, admin.getId()));
    }

    private LocalDateTime reviewedAtOf(Long clubId) {
        Timestamp reviewedAt = jdbcTemplate.queryForObject(
                "SELECT reviewed_at FROM club_registration WHERE club_id = ?", Timestamp.class, clubId);
        return reviewedAt == null ? null : reviewedAt.toLocalDateTime();
    }

    private Long registrationIdOf(Long clubId) {
        return jdbcTemplate.queryForObject("SELECT id FROM club_registration WHERE club_id = ?", Long.class, clubId);
    }
}
