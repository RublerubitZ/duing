package com.duing.domain.notification.listener;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.clubregistration.event.ClubRegistrationSubmittedEvent;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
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
import org.springframework.transaction.support.TransactionTemplate;

/** 등록 신청 접수 → 총동연 전원 알림(스펙 §7-4). 실제 제출 API → 커밋 직전 리스너 경로를 그대로 탄다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ClubRegistrationReceivedNotificationTest extends IntegrationTestBase {

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired NotificationRepository notificationRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired ApplicationEventPublisher eventPublisher;

    private User firstAdmin;
    private User secondAdmin;
    private User requester;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        firstAdmin = userRepository.save(UserFixture.admin());
        secondAdmin = userRepository.save(UserFixture.admin());
        requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
    }

    @Test
    @DisplayName("학생이 동아리 등록을 신청하면 총동연 전원에게 동아리 이름만 담은 접수 알림이 1건씩 남고 신청자에게는 없다")
    void submissionNotifiesEveryAdminOnce() {
        Long clubId = submit(ClubRegistrationFixture.central("접수알림중앙", requester.getStudentId(), 25).toRequestBody());
        Long registrationId = jdbcTemplate.queryForObject(
                "SELECT id FROM club_registration WHERE club_id = ?", Long.class, clubId);

        for (User admin : List.of(firstAdmin, secondAdmin)) {
            List<Notification> received = receivedOf(admin);
            assertThat(received).hasSize(1);
            Notification notification = received.get(0);
            assertThat(notification.getBody()).isEqualTo("접수알림중앙");
            assertThat(notification.getLinkUrl()).isEqualTo("/admin/clubs/" + clubId);
            assertThat(notification.getDedupKey()).isEqualTo("CLUB_REGISTRATION_RECEIVED:r=" + registrationId);
        }
        assertThat(receivedOf(requester)).isEmpty();
    }

    @Test
    @DisplayName("같은 접수 이벤트가 두 번 와도 관리자마다 접수 알림은 1건이다")
    void duplicateEventKeepsOneNotificationPerAdmin() {
        ClubRegistrationSubmittedEvent event = new ClubRegistrationSubmittedEvent(901L, 902L, "중복접수동아리");

        publishCommitted(event);
        publishCommitted(event);

        assertThat(receivedOf(firstAdmin)).hasSize(1);
        assertThat(receivedOf(secondAdmin)).hasSize(1);
    }

    @Test
    @DisplayName("접수 이벤트를 낸 트랜잭션이 롤백되면 접수 알림이 남지 않는다")
    void rolledBackSubmissionSendsNothing() {
        transactionTemplate.executeWithoutResult(transactionStatus -> {
            eventPublisher.publishEvent(new ClubRegistrationSubmittedEvent(903L, 904L, "롤백접수동아리"));
            transactionStatus.setRollbackOnly();
        });

        assertThat(receivedOf(firstAdmin)).isEmpty();
        assertThat(receivedOf(secondAdmin)).isEmpty();
    }

    @Test
    @DisplayName("한 관리자의 접수 알림 저장이 실패해도 제출은 201 로 남고 다른 관리자는 접수 알림을 받는다")
    void notificationFailureKeepsSubmissionAndOtherAdmins() {
        whileNotificationsAreRejectedFor(firstAdmin, () -> {
            Long clubId = submit(
                    ClubRegistrationFixture.central("실패격리중앙", requester.getStudentId(), 25).toRequestBody());

            assertThat(jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM club_registration WHERE club_id = ?", Integer.class, clubId)).isEqualTo(1);
        });

        assertThat(receivedOf(firstAdmin)).isEmpty();
        assertThat(receivedOf(secondAdmin)).hasSize(1);
    }

    /** DB 가 이 사용자의 알림 저장만 거부하게 해 놓고 작업을 실행한다. */
    private void whileNotificationsAreRejectedFor(User user, Runnable work) {
        jdbcTemplate.execute("ALTER TABLE notification ADD CONSTRAINT reject_user CHECK (user_id <> " + user.getId() + ")");
        try {
            work.run();
        } finally {
            jdbcTemplate.execute("ALTER TABLE notification DROP CONSTRAINT reject_user");
        }
    }

    private void publishCommitted(Object event) {
        transactionTemplate.executeWithoutResult(transactionStatus -> eventPublisher.publishEvent(event));
    }

    private List<Notification> receivedOf(User user) {
        return notificationRepository.findAll().stream()
                .filter(notification -> notification.getUserId().equals(user.getId())
                        && notification.getType() == NotificationType.CLUB_REGISTRATION_RECEIVED)
                .toList();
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
}
