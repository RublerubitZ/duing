package com.duing.domain.notification.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.AdditionalAnswers.delegatesTo;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.InterviewRoundFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.interview.entity.InterviewRound;
import com.duing.domain.interview.entity.InterviewRoundMember;
import com.duing.domain.interview.entity.RoundMemberStatus;
import com.duing.domain.interview.entity.RoundStatus;
import com.duing.domain.interview.event.InterviewAvailabilityRequestedEvent;
import com.duing.domain.interview.repository.InterviewRoundMemberRepository;
import com.duing.domain.interview.repository.InterviewRoundRepository;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.notification.service.NotificationService;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.RecruitmentClosedVia;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.TimeZone;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 보내지 않는 경우는 항상 받는 사람(대조군)과 함께 만든다 — 잡이 아무 일도 하지 않아 통과하는 것을 막는다.
 * 요청·다시 알림은 실제 리스너를 거쳐 만든다 — 리스너의 dedupKey 모양이 바뀌면 12시간 규칙 테스트가 깨지게.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = "duing.notification.jobs.enabled=true")
class InterviewResponseDeadlineReminderJobTest extends IntegrationTestBase {

    @Autowired private InterviewResponseDeadlineReminderJob job;
    @Autowired private ClubRepository clubRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private RecruitmentRepository recruitmentRepository;
    @Autowired private ApplicationRepository applicationRepository;
    @Autowired private InterviewRoundRepository interviewRoundRepository;
    @Autowired private InterviewRoundMemberRepository interviewRoundMemberRepository;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private NotificationService notificationService;
    @Autowired private ApplicationEventPublisher eventPublisher;
    @Autowired private TransactionTemplate transactionTemplate;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private Clock clock;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());
    private final TimeZone originalDefaultZone = TimeZone.getDefault();

    @AfterEach
    void restoreDefaultZone() {
        TimeZone.setDefault(originalDefaultZone);
    }

    @Test
    @DisplayName("응답 마감이 하루 남았는데 아직 답하지 않은 지원자에게 마감 시각과 지원서 링크가 담긴 알림이 한 건 간다")
    void remindsUnansweredApplicantOneDayBeforeDeadline() {
        Target target = saveTarget();

        job.run();

        List<Notification> notifications = notificationRepository.findAll();
        assertThat(notifications).hasSize(1);
        Notification reminder = notifications.get(0);
        LocalDateTime deadline = target.round().getAvailabilityDeadline();
        assertThat(reminder.getUserId()).isEqualTo(target.applicant().getId());
        assertThat(reminder.getType()).isEqualTo(NotificationType.INTERVIEW_AVAILABILITY_REQUESTED);
        assertThat(reminder.getTitle()).isEqualTo(target.club().getName() + " 면접 시간 응답 마감 하루 전");
        assertThat(reminder.getBody()).isEqualTo(
                deadline.format(DateTimeFormatter.ofPattern("MM/dd HH:mm")) + " 까지 면접 가능 시간을 선택해주세요");
        assertThat(reminder.getLinkUrl()).isEqualTo("/me/applications/" + target.application().getId());
        assertThat(reminder.getPayload()).containsOnlyKeys("applicationId", "roundId");
        assertThat(((Number) reminder.getPayload().get("applicationId")).longValue())
                .isEqualTo(target.application().getId());
        assertThat(((Number) reminder.getPayload().get("roundId")).longValue()).isEqualTo(target.round().getId());
        assertThat(reminder.getDedupKey()).isEqualTo(dedupKeyPrefix(target) + "d=" + deadline);
    }

    @Test
    @DisplayName("같은 마감으로는 12시간이 지난 뒤 다시 돌아도 알림이 한 건만 남는다")
    void sendsOncePerDeadline() {
        Target target = saveTarget();
        job.run();
        backdateNotificationsOf(target, 13);

        job.run();

        assertOnlyNotified(target);
    }

    @Test
    @DisplayName("마감을 늘리면 새 마감 하루 전에 한 건 더 간다")
    void sendsAgainForExtendedDeadline() {
        Target target = saveTarget();
        job.run();
        backdateNotificationsOf(target, 13);
        extendDeadline(target);

        job.run();

        assertOnlyNotified(target, target);
    }

    @Test
    @DisplayName("방금 자동 알림이 갔으면 마감이 조금 늘어도 연달아 가지 않는다")
    void doesNotRepeatRightAfterReminderWhenDeadlineMovesSlightly() {
        Target target = saveTarget();
        job.run();
        extendDeadline(target);

        job.run();

        assertOnlyNotified(target);
    }

    @ParameterizedTest(name = "마감 {0}시간 뒤")
    @ValueSource(ints = {22, 26})
    @DisplayName("마감이 23~25시간 뒤가 아니면 가지 않는다")
    void skipsDeadlinesOutsideWindow(int hoursUntilDeadline) {
        Target control = saveTarget();
        saveTarget(hoursUntilDeadline, RoundStatus.COLLECTING, ApplicationStatus.INTERVIEW_PENDING,
                RoundMemberStatus.INVITED);

        job.run();

        assertOnlyNotified(control);
    }

    @ParameterizedTest
    @EnumSource(value = RoundMemberStatus.class, mode = EnumSource.Mode.EXCLUDE, names = "INVITED")
    @DisplayName("이미 답했거나 되는 시간이 없다고 했거나 제외된 사람에게는 가지 않는다")
    void skipsMembersWhoAnsweredOrLeft(RoundMemberStatus memberStatus) {
        Target control = saveTarget();
        saveTarget(24, RoundStatus.COLLECTING, ApplicationStatus.INTERVIEW_PENDING, memberStatus);

        job.run();

        assertOnlyNotified(control);
    }

    @ParameterizedTest
    @EnumSource(value = RoundStatus.class, mode = EnumSource.Mode.EXCLUDE, names = "COLLECTING")
    @DisplayName("응답을 받는 중이 아닌 라운드에서는 가지 않는다")
    void skipsRoundsNotCollecting(RoundStatus roundStatus) {
        Target control = saveTarget();
        saveTarget(24, roundStatus, ApplicationStatus.INTERVIEW_PENDING, RoundMemberStatus.INVITED);

        job.run();

        assertOnlyNotified(control);
    }

    @ParameterizedTest
    @EnumSource(value = ApplicationStatus.class, names = {"ACCEPTED", "REJECTED"})
    @DisplayName("결과가 정해진 지원자에게는 가지 않는다")
    void skipsDecidedApplications(ApplicationStatus applicationStatus) {
        Target control = saveTarget();
        saveTarget(24, RoundStatus.COLLECTING, applicationStatus, RoundMemberStatus.INVITED);

        job.run();

        assertOnlyNotified(control);
    }

    @Test
    @DisplayName("닫힌 모집의 지원자에게는 가지 않는다")
    void skipsClosedRecruitments() {
        Target control = saveTarget();
        Target closed = saveTarget();
        Recruitment recruitment = recruitmentRepository.findById(closed.round().getRecruitmentId()).orElseThrow();
        recruitment.close(LocalDateTime.now(clock), RecruitmentClosedVia.AUTO, null);
        recruitmentRepository.save(recruitment);

        job.run();

        assertOnlyNotified(control);
    }

    @Test
    @DisplayName("탈퇴한 지원자에게는 가지 않는다")
    void skipsWithdrawnApplicants() {
        Target control = saveTarget();
        Target withdrawn = saveTarget();
        userRepository.delete(withdrawn.applicant());

        job.run();

        assertOnlyNotified(control);
    }

    @ParameterizedTest(name = "JVM 시각대 {0}")
    @ValueSource(strings = {"Asia/Seoul", "UTC"})
    @DisplayName("12시간 안에 요청이나 다시 알림을 받은 사람은 건너뛰고, 그보다 전에 받은 사람에게는 간다 — JVM 시각대와 무관하다")
    void skipsOnlyApplicantsRequestedWithinTwelveHours(String jvmZone) {
        TimeZone.setDefault(TimeZone.getTimeZone(jvmZone));
        Target requestedFourHoursAgo = saveTarget();
        requestAvailability(requestedFourHoursAgo);
        backdateNotificationsOf(requestedFourHoursAgo, 4);
        Target requestedThirteenHoursAgo = saveTarget();
        requestAvailability(requestedThirteenHoursAgo);
        backdateNotificationsOf(requestedThirteenHoursAgo, 13);

        job.run();

        // 요청 알림 두 건에 더해 13시간 전에 받은 사람에게만 한 건 늘어난다.
        assertOnlyNotified(requestedFourHoursAgo, requestedThirteenHoursAgo, requestedThirteenHoursAgo);
    }

    @Test
    @DisplayName("다른 동아리에서 방금 면접 시간 요청을 받았어도 이 동아리의 마감 알림은 간다")
    void recentRequestFromAnotherRoundDoesNotSuppress() {
        User applicant = userRepository.save(UserFixture.unique());
        Target justRequested = saveTarget(applicant, 24, RoundStatus.COLLECTING,
                ApplicationStatus.INTERVIEW_PENDING, RoundMemberStatus.INVITED);
        requestAvailability(justRequested);
        Target other = saveTarget(applicant, 24, RoundStatus.COLLECTING,
                ApplicationStatus.INTERVIEW_PENDING, RoundMemberStatus.INVITED);

        job.run();

        assertThat(notificationRepository.findAll()).extracting(Notification::getLinkUrl)
                .containsExactlyInAnyOrder(
                        "/me/applications/" + justRequested.application().getId(),
                        "/me/applications/" + other.application().getId());
    }

    @Test
    @DisplayName("한 사람의 알림이 실패해도 나머지 사람에게는 간다")
    void oneFailureDoesNotStopTheRest() {
        Target first = saveTarget();
        Target failing = saveTarget();
        Target last = saveTarget();
        NotificationService partlyFailingService = mock(NotificationService.class, delegatesTo(notificationService));
        doThrow(new IllegalStateException("알림 저장 실패")).when(partlyFailingService).createIfAbsent(
                argThat(command -> command.userId().equals(failing.applicant().getId())));

        new InterviewResponseDeadlineReminderJob(interviewRoundMemberRepository, applicationRepository,
                notificationRepository, partlyFailingService, clock).run();

        assertOnlyNotified(first, last);
    }

    @Test
    @DisplayName("대상을 읽은 뒤 보내기 전에 답한 사람에게는 가지 않고, 나머지 사람에게는 간다")
    void skipsApplicantWhoAnswersBetweenLookupAndSend() {
        Target control = saveTarget();
        Target answering = saveTarget();

        runWithChangeBetweenLookupAndSend(() -> {
            InterviewRoundMember member = interviewRoundMemberRepository.findByRoundIdAndApplicationId(
                    answering.round().getId(), answering.application().getId()).orElseThrow();
            member.markResponded();
            interviewRoundMemberRepository.save(member);
        });

        assertOnlyNotified(control);
    }

    @Test
    @DisplayName("대상을 읽은 뒤 보내기 전에 라운드가 취소되면 가지 않고, 다른 라운드 사람에게는 간다")
    void skipsRoundCancelledBetweenLookupAndSend() {
        Target control = saveTarget();
        Target cancelled = saveTarget();

        runWithChangeBetweenLookupAndSend(() -> {
            InterviewRound round = interviewRoundRepository.findById(cancelled.round().getId()).orElseThrow();
            round.cancel();
            interviewRoundRepository.save(round);
        });

        assertOnlyNotified(control);
    }

    @Test
    @DisplayName("대상을 읽은 뒤 보내기 전에 마감이 늘면 옛 마감으로는 가지 않고, 다음 실행에서 새 마감으로 한 건 간다")
    void doesNotSendOldDeadlineWhenExtendedBetweenLookupAndSend() {
        Target control = saveTarget();
        Target extended = saveTarget();

        runWithChangeBetweenLookupAndSend(() -> extendDeadline(extended));

        assertOnlyNotified(control);

        job.run();

        assertOnlyNotified(control, extended);
    }

    // ── 준비·확인 ───────────────────────────────────────────────────────────────

    private record Target(User applicant, Club club, Application application, InterviewRound round) {
    }

    /** 알림을 받아야 하는 사람 — 응답 받는 중, 마감 24시간 뒤, 아직 답하지 않음. */
    private Target saveTarget() {
        return saveTarget(24, RoundStatus.COLLECTING, ApplicationStatus.INTERVIEW_PENDING, RoundMemberStatus.INVITED);
    }

    private Target saveTarget(int hoursUntilDeadline, RoundStatus roundStatus, ApplicationStatus applicationStatus,
                              RoundMemberStatus memberStatus) {
        return saveTarget(userRepository.save(UserFixture.unique()), hoursUntilDeadline, roundStatus,
                applicationStatus, memberStatus);
    }

    private Target saveTarget(User applicant, int hoursUntilDeadline, RoundStatus roundStatus,
                              ApplicationStatus applicationStatus, RoundMemberStatus memberStatus) {
        Club club = clubRepository.save(ClubFixture.academic("응답마감동아리" + sequence.getAndIncrement()));
        LocalDate today = LocalDate.now(clock);
        Recruitment recruitment = recruitmentRepository.save(Recruitment.create(
                club, "면접모집", null, today, today.plusDays(30), 10));
        Application application = Application.submit(recruitment, applicant, List.of());
        ReflectionTestUtils.setField(application, "status", applicationStatus);
        applicationRepository.save(application);

        LocalDateTime deadline = LocalDateTime.now(clock).plusHours(hoursUntilDeadline).truncatedTo(ChronoUnit.MINUTES);
        InterviewRound round = interviewRoundRepository.save(InterviewRoundFixture.withStatus(
                recruitment.getId(), deadline, null, roundStatus));
        InterviewRoundMember member = InterviewRoundMember.invite(round.getId(), application.getId());
        ReflectionTestUtils.setField(member, "status", memberStatus);
        interviewRoundMemberRepository.save(member);
        return new Target(applicant, club, application, round);
    }

    /** 지원 조회는 대상 조회와 발송 사이에 있다 — 그 순간에 변경이 커밋된 것으로 만든다. */
    private void runWithChangeBetweenLookupAndSend(Runnable change) {
        ApplicationRepository changingMeanwhile = mock(ApplicationRepository.class, delegatesTo(applicationRepository));
        doAnswer(invocation -> {
            change.run();
            return applicationRepository.findAllWithRecruitmentAndClubByIdIn(invocation.getArgument(0));
        }).when(changingMeanwhile).findAllWithRecruitmentAndClubByIdIn(any());

        new InterviewResponseDeadlineReminderJob(interviewRoundMemberRepository, changingMeanwhile,
                notificationRepository, notificationService, clock).run();
    }

    private void requestAvailability(Target target) {
        transactionTemplate.executeWithoutResult(transactionStatus -> eventPublisher.publishEvent(
                new InterviewAvailabilityRequestedEvent(
                        target.round().getId(), List.of(target.application().getId()), 1)));
    }

    /** 창(23~25시간) 안에서 마감만 30분 늦춘다. */
    private void extendDeadline(Target target) {
        InterviewRound round = interviewRoundRepository.findById(target.round().getId()).orElseThrow();
        round.updateDeadline(round.getAvailabilityDeadline().plusMinutes(30), LocalDateTime.now(clock));
        interviewRoundRepository.save(round);
    }

    /** created_at 은 JVM 벽시계로 저장된다. */
    private void backdateNotificationsOf(Target target, int hoursAgo) {
        int updated = jdbcTemplate.update("UPDATE notification SET created_at = ? WHERE user_id = ?",
                Timestamp.valueOf(LocalDateTime.now().minusHours(hoursAgo)), target.applicant().getId());
        assertThat(updated).isEqualTo(1);
    }

    private String dedupKeyPrefix(Target target) {
        return "INTERVIEW_AVAILABILITY_REQUESTED:r=" + target.round().getId()
                + ":a=" + target.application().getId() + ":";
    }

    private void assertOnlyNotified(Target... expectedTargets) {
        assertThat(notificationRepository.findAll()).extracting(Notification::getUserId)
                .containsExactlyInAnyOrder(List.of(expectedTargets).stream()
                        .map(target -> target.applicant().getId()).toArray(Long[]::new));
    }
}
