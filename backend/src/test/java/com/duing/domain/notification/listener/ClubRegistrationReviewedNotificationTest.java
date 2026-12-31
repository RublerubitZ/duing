package com.duing.domain.notification.listener;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.doThrow;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.service.ClubService;
import com.duing.domain.club.service.dto.command.UpdateClubStatusCommand;
import com.duing.domain.clubregistration.event.ClubRegistrationResult;
import com.duing.domain.clubregistration.event.ClubRegistrationReviewedEvent;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.notification.service.NotificationService;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import com.duing.global.time.TimeMapper;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;

/** 승인·반려 → 신청자 결과 알림(스펙 §7-4). 실제 상태 변경 API → 동기 리스너 → AFTER_COMMIT 경로를 탄다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ClubRegistrationReviewedNotificationTest extends IntegrationTestBase {

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired NotificationRepository notificationRepository;
    @Autowired ClubService clubService;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired ApplicationEventPublisher eventPublisher;
    // 알림 저장 실패를 주입할 때만 스텁한다. 스텁하지 않으면 실제 서비스에 위임하고, 스텁은 테스트마다 초기화된다.
    @MockitoSpyBean NotificationService notificationService;

    private User admin;
    private User requester;
    private String adminToken;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        admin = userRepository.save(UserFixture.admin());
        requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        adminToken = jwtTokenProvider.createToken(admin.getId(), admin.getRole().name());
    }

    @Test
    @DisplayName("학생 신청 동아리를 승인하면 신청자에게 동아리 이름만 담은 승인 알림이 1건 남고, 중복 방지 키에 심사 시각(초)이 들어간다")
    void approvalNotifiesRequester() {
        Long clubId = submit(ClubRegistrationFixture.college("승인알림동아리", 12).toRequestBody());

        changeStatus(clubId, "ACTIVE", null);

        List<Notification> approved = notificationsOf(requester, NotificationType.CLUB_REGISTRATION_APPROVED);
        assertThat(approved).hasSize(1);
        Notification notification = approved.get(0);
        assertThat(notification.getBody()).isEqualTo("승인알림동아리");
        assertThat(notification.getLinkUrl()).isEqualTo("/me/club-registration");
        String prefix = "CLUB_REGISTRATION_APPROVED:r=" + registrationIdOf(clubId) + ":t=";
        assertThat(notification.getDedupKey()).startsWith(prefix);
        long reviewedEpochSecond = TimeMapper.systemWallClockToInstant(reviewedAtOf(clubId)).getEpochSecond();
        assertThat(Long.parseLong(notification.getDedupKey().substring(prefix.length())))
                .isCloseTo(reviewedEpochSecond, within(1L));
        assertThat(notificationsOf(admin, NotificationType.CLUB_REGISTRATION_APPROVED)).isEmpty();
    }

    @Test
    @DisplayName("반려하면 신청자에게 반려 알림이 남고 반려 사유는 알림 어디에도 싣지 않는다")
    void rejectionNotifiesWithoutReason() {
        Long clubId = submit(ClubRegistrationFixture.college("반려알림동아리", 12).toRequestBody());

        changeStatus(clubId, "REJECTED", "회칙 사본이 필요합니다");

        List<Notification> rejected = notificationsOf(requester, NotificationType.CLUB_REGISTRATION_REJECTED);
        assertThat(rejected).hasSize(1);
        Notification notification = rejected.get(0);
        assertThat(notification.getBody()).isEqualTo("반려알림동아리");
        assertThat(notification.getTitle()).doesNotContain("회칙 사본");
        assertThat(notification.getPayload().values()).doesNotContain("회칙 사본이 필요합니다");
        assertThat(notification.getLinkUrl()).isEqualTo("/me/club-registration");
    }

    @Test
    @DisplayName("승인 뒤 운영 중단·재개는 승인 알림을 다시 보내지 않는다")
    void reactivationDoesNotNotifyAgain() {
        Long clubId = submit(ClubRegistrationFixture.college("재개알림동아리", 12).toRequestBody());
        changeStatus(clubId, "ACTIVE", null);

        changeStatus(clubId, "INACTIVE", null);
        changeStatus(clubId, "ACTIVE", null);

        assertThat(notificationsOf(requester, NotificationType.CLUB_REGISTRATION_APPROVED)).hasSize(1);
    }

    @Test
    @DisplayName("같은 심사 결과 이벤트는 한 번만 알리고, 재심사 뒤 다른 심사 시각의 결과는 따로 알린다")
    void dedupDistinguishesReviewTimes() {
        LocalDateTime firstReview = LocalDateTime.of(2026, 12, 20, 10, 0);
        ClubRegistrationReviewedEvent firstRejection = new ClubRegistrationReviewedEvent(
                911L, 912L, requester.getId(), "재반려동아리", ClubRegistrationResult.REJECTED, firstReview);

        publishCommitted(firstRejection);
        publishCommitted(firstRejection);
        publishCommitted(new ClubRegistrationReviewedEvent(
                911L, 912L, requester.getId(), "재반려동아리", ClubRegistrationResult.REJECTED, firstReview.plusMinutes(30)));

        assertThat(notificationsOf(requester, NotificationType.CLUB_REGISTRATION_REJECTED)).hasSize(2);
    }

    @Test
    @DisplayName("승인 트랜잭션이 롤백되면 승인 알림이 없고 심사 시각도 비어 있다")
    void rolledBackApprovalSendsNothing() {
        Long clubId = submit(ClubRegistrationFixture.college("롤백승인동아리", 12).toRequestBody());

        transactionTemplate.executeWithoutResult(transactionStatus -> {
            clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.ACTIVE, null, admin.getId()));
            transactionStatus.setRollbackOnly();
        });

        assertThat(notificationsOf(requester, NotificationType.CLUB_REGISTRATION_APPROVED)).isEmpty();
        assertThat(reviewedAtOf(clubId)).isNull();
    }

    @Test
    @DisplayName("결과 알림 저장이 실패해도 승인은 204 로 커밋되고 심사 시각이 남는다")
    void notificationFailureKeepsApproval() {
        Long clubId = submit(ClubRegistrationFixture.college("실패격리동아리", 12).toRequestBody());
        doThrow(new IllegalStateException("주입된 알림 실패")).when(notificationService).createIfAbsent(any());

        changeStatus(clubId, "ACTIVE", null);

        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ?", String.class, clubId))
                .isEqualTo("ACTIVE");
        assertThat(reviewedAtOf(clubId)).isNotNull();
        assertThat(notificationsOf(requester, NotificationType.CLUB_REGISTRATION_APPROVED)).isEmpty();
    }

    private void publishCommitted(Object event) {
        transactionTemplate.executeWithoutResult(transactionStatus -> eventPublisher.publishEvent(event));
    }

    private List<Notification> notificationsOf(User user, NotificationType type) {
        return notificationRepository.findAll().stream()
                .filter(notification -> notification.getUserId().equals(user.getId()) && notification.getType() == type)
                .toList();
    }

    private void changeStatus(Long clubId, String status, String rejectionReason) {
        Map<String, Object> body = new HashMap<>();
        body.put("status", status);
        body.put("rejectionReason", rejectionReason);
        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                    .body(body)
                .when()
                    .patch("/api/v1/admin/clubs/{clubId}/status", clubId)
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());
    }

    private Long submit(Map<String, Object> body) {
        Number clubId = RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer "
                            + jwtTokenProvider.createToken(requester.getId(), requester.getRole().name()))
                    .contentType(ContentType.JSON)
                    .body(body)
                .when()
                    .post("/api/v1/club-registrations")
                .then()
                    .statusCode(HttpStatus.CREATED.value())
                    .extract().path("data.clubId");
        return clubId.longValue();
    }

    private Long registrationIdOf(Long clubId) {
        return jdbcTemplate.queryForObject("SELECT id FROM club_registration WHERE club_id = ?", Long.class, clubId);
    }

    private LocalDateTime reviewedAtOf(Long clubId) {
        Timestamp reviewedAt = jdbcTemplate.queryForObject(
                "SELECT reviewed_at FROM club_registration WHERE club_id = ?", Timestamp.class, clubId);
        return reviewedAt == null ? null : reviewedAt.toLocalDateTime();
    }
}
