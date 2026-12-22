package com.duing.domain.application.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.PendingItemsFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.application.service.dto.command.BulkUpdateApplicationStatusCommand;
import com.duing.domain.application.service.dto.command.UpdateApplicationStatusCommand;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.time.Clock;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ApplicationResultNotificationTest extends IntegrationTestBase {

    @Autowired ApplicationService applicationService;
    @Autowired ApplicationRepository applicationRepository;
    @Autowired RecruitmentRepository recruitmentRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired UserRepository userRepository;
    @Autowired NotificationRepository notificationRepository;
    @Autowired Clock clock;

    private User leader;
    private Club club;

    @BeforeEach
    void setUp() {
        leader = userRepository.save(UserFixture.unique());
        club = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
    }

    @ParameterizedTest(name = "{0}, 마감된 모집 {1}")
    @CsvSource({"ACCEPTED, false", "REJECTED, false", "ACCEPTED, true", "REJECTED, true"})
    @DisplayName("결과를 정하면 지원자에게 알림 한 건을 남기고, 합격인지 불합격인지는 어디에도 적지 않는다")
    void notifiesApplicantWithoutRevealingResult(ApplicationStatus result, boolean closedRecruitment) {
        Application application = saveApplication(closedRecruitment, ApplicationStatus.INTERVIEW_PENDING);

        decide(application, result);

        assertThat(notificationRepository.findAll()).singleElement().satisfies(notification -> {
            assertThat(notification.getUserId()).isEqualTo(application.getUser().getId());
            assertThat(notification.getType()).isEqualTo(NotificationType.APPLICATION_RESULT);
            assertThat(notification.getTitle()).isEqualTo(club.getName() + " 지원 결과가 나왔어요");
            assertThat(notification.getBody()).isEqualTo("눌러서 결과를 확인해 주세요.");
            assertThat(notification.getLinkUrl()).isEqualTo("/me/applications/" + application.getId());
            assertThat(notification.getPayload()).containsOnlyKeys("applicationId");
        });
    }

    @Test
    @DisplayName("알림을 저장하지 못하면 결과도 정해지지 않는다 — 알림 없이 결과만 남으면 다시 보낼 기회가 없다")
    void resultRollsBackWithNotification() {
        Application application = saveApplication(false, ApplicationStatus.SUBMITTED);
        // 같은 키의 알림을 미리 두어 저장을 실패시킨다.
        notificationRepository.save(Notification.create(application.getUser().getId(),
                NotificationType.APPLICATION_RESULT, "제목", "본문", "/me", Map.of(),
                "APPLICATION_RESULT:a=" + application.getId()));

        assertThatThrownBy(() -> decide(application, ApplicationStatus.REJECTED))
                .isInstanceOf(DataIntegrityViolationException.class);

        assertThat(applicationRepository.findById(application.getId()).orElseThrow().getStatus())
                .isEqualTo(ApplicationStatus.SUBMITTED);
    }

    @Test
    @DisplayName("보류는 지원자에게 보이지 않는 상태라 알리지 않는다")
    void doesNotNotifyOnHold() {
        decide(saveApplication(false, ApplicationStatus.SUBMITTED), ApplicationStatus.ON_HOLD);

        assertThat(notificationRepository.findAll()).isEmpty();
    }

    @Test
    @DisplayName("일괄 처리는 바뀐 지원자에게만 한 건씩 알리고, 이미 결과가 난 지원자에게 다시 알리지 않는다")
    void bulkNotifiesOnlyChangedApplicants() {
        Application alreadyRejected = saveApplication(true, ApplicationStatus.SUBMITTED);
        decide(alreadyRejected, ApplicationStatus.REJECTED);
        Application first = saveApplication(true, ApplicationStatus.SUBMITTED);
        Application second = saveApplication(true, ApplicationStatus.SUBMITTED);

        applicationService.bulkUpdateStatus(new BulkUpdateApplicationStatusCommand(
                List.of(alreadyRejected.getId(), first.getId(), second.getId()),
                leader.getId(), ApplicationStatus.REJECTED));

        assertThat(notificationRepository.findAll()).extracting(Notification::getUserId)
                .containsExactlyInAnyOrder(
                        alreadyRejected.getUser().getId(), first.getUser().getId(), second.getUser().getId());
    }

    @Test
    @DisplayName("총동연의 운영 중단·폐쇄 정리로 끝난 지원은 알리지 않는다")
    void doesNotNotifyOnFederationCleanup() {
        saveApplication(true, ApplicationStatus.SUBMITTED);
        applicationService.rejectActiveOnClubDeactivation(club.getId(), leader.getId());
        Application onClosure = saveApplication(true, ApplicationStatus.SUBMITTED);
        applicationService.rejectActiveOnClubClosure(
                List.of(onClosure.getRecruitment().getId()), leader.getId());

        assertThat(notificationRepository.findAll()).isEmpty();
    }

    private void decide(Application application, ApplicationStatus status) {
        applicationService.updateStatus(
                new UpdateApplicationStatusCommand(application.getId(), leader.getId(), status));
    }

    private Application saveApplication(boolean closedRecruitment, ApplicationStatus status) {
        Recruitment recruitment = PendingItemsFixture.saveRecruitment(
                recruitmentRepository, club, LocalDate.now(clock), closedRecruitment);
        return PendingItemsFixture.saveApplication(applicationRepository, recruitment,
                userRepository.save(UserFixture.unique()), status);
    }
}
