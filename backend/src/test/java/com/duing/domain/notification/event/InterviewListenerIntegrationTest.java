package com.duing.domain.notification.event;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.tuple;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.InterviewRoundFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.interview.entity.InterviewRound;
import com.duing.domain.interview.entity.InterviewRoundMember;
import com.duing.domain.interview.entity.InterviewSchedule;
import com.duing.domain.interview.entity.InterviewSlot;
import com.duing.domain.interview.entity.RoundStatus;
import com.duing.domain.interview.event.InterviewAvailabilityRequestedEvent;
import com.duing.domain.interview.event.InterviewCancelledEvent;
import com.duing.domain.interview.event.InterviewScheduledEvent;
import com.duing.domain.interview.event.InterviewUpdatedEvent;
import com.duing.domain.interview.repository.InterviewRoundMemberRepository;
import com.duing.domain.interview.repository.InterviewRoundRepository;
import com.duing.domain.interview.repository.InterviewScheduleRepository;
import com.duing.domain.interview.repository.InterviewSlotRepository;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.hibernate.annotations.SQLRestriction;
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

// 이 테스트는 리스너 계약만 고정한다(라운드 취소가 이벤트를 내보내는 조건은 LeaderInterviewRoundManageControllerTest) —
// 이벤트를 직접 발행해 INTERVIEW_UPDATED / INTERVIEW_CANCELLED 알림 생성·dedup·예외 격리를 검증한다.
// 요청·확정·변경·취소 알림은 결과가 정해진(INTERVIEW_PENDING 이 아닌) 지원에는 만들지 않는다 — "0건"은 면접 대상 대조군과 함께 본다.
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class InterviewListenerIntegrationTest extends IntegrationTestBase {

    @Autowired private ApplicationEventPublisher eventPublisher;
    @Autowired private TransactionTemplate transactionTemplate;
    @Autowired private ApplicationRepository applicationRepository;
    @Autowired private InterviewRoundRepository roundRepository;
    @Autowired private InterviewRoundMemberRepository roundMemberRepository;
    @Autowired private InterviewSlotRepository slotRepository;
    @Autowired private InterviewScheduleRepository scheduleRepository;
    @Autowired private RecruitmentRepository recruitmentRepository;
    @Autowired private ClubRepository clubRepository;
    @Autowired private ClubMemberRepository clubMemberRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    // ── 헬퍼 ────────────────────────────────────────────────────────────────────

    private User saveUser(String nameSuffix) {
        long unique = sequence.incrementAndGet();
        return userRepository.save(User.create(
                String.format("%010d", unique % 10_000_000_000L),
                nameSuffix + unique,
                "hashed",
                UserRole.STUDENT,
                Grade.FRESHMAN,
                College.IT_ENGINEERING,
                "미설정",
                "010-0000-0000",
                LocalDateTime.now()));
    }

    private Club saveActiveClub() {
        long unique = sequence.incrementAndGet();
        Club club = Club.create("리스너테스트동아리" + unique,
                ClubCategory.ACADEMIC, "공학계열", "설명", null);
        ReflectionTestUtils.setField(club, "status", ClubStatus.ACTIVE);
        return clubRepository.save(club);
    }

    private Recruitment saveRecruitment(Club club) {
        LocalDate today = LocalDate.now();
        return recruitmentRepository.save(
                Recruitment.create(club, "모집" + sequence.incrementAndGet(),
                        null, today.minusDays(1), today.plusDays(7), 10));
    }

    private InterviewRound saveCollectingRound(Recruitment recruitment) {
        return roundRepository.save(InterviewRoundFixture.withStatus(
                recruitment.getId(), LocalDateTime.now().plusDays(3), null, RoundStatus.COLLECTING));
    }

    private InterviewSlot saveSlot(Long roundId) {
        return slotRepository.save(InterviewSlot.create(
                roundId,
                LocalDateTime.now().plusDays(7),
                LocalDateTime.now().plusDays(7).plusHours(1),
                5));
    }

    private Application saveInterviewPendingApplication(Recruitment recruitment, User user) {
        return saveApplicationWithStatus(recruitment, user, ApplicationStatus.INTERVIEW_PENDING);
    }

    private Application saveApplicationWithStatus(Recruitment recruitment, User user, ApplicationStatus status) {
        Application application = Application.submit(recruitment, user, List.of());
        ReflectionTestUtils.setField(application, "status", status);
        return applicationRepository.save(application);
    }

    private InterviewSchedule saveAssignedSchedule(Long applicationId, Long slotId, Long roundId) {
        return scheduleRepository.save(
                InterviewSchedule.create(applicationId, slotId, roundId, LocalDateTime.now().minusMinutes(10)));
    }

    /**
     * 리스너가 {@code @TransactionalEventListener(BEFORE_COMMIT)} 이므로
     * 커밋되는 트랜잭션 안에서 발행해야 핸들러가 동작한다.
     */
    private void publishInTransaction(Object event) {
        transactionTemplate.executeWithoutResult(transactionStatus -> eventPublisher.publishEvent(event));
    }

    private void softDelete(String table, Long id) {
        jdbcTemplate.update("UPDATE " + table + " SET deleted_at = now() WHERE id = ?", id);
    }

    private long countNotifications(User recipient, NotificationType type) {
        return notificationRepository.findAll().stream()
                .filter(notification -> notification.getUserId().equals(recipient.getId()))
                .filter(notification -> notification.getType() == type)
                .count();
    }

    // ── 테스트 ───────────────────────────────────────────────────────────────────

    @Test
    @DisplayName("InterviewUpdatedEvent 발행 시 대상 사용자에게 INTERVIEW_UPDATED 알림이 생성된다")
    void 슬롯_이동_시_INTERVIEW_UPDATED_알림_생성() {
        Club club = saveActiveClub();
        User leader = saveUser("리더");
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);
        InterviewSlot slotB = saveSlot(round.getId());

        User applicant = saveUser("지원자");
        Application application = saveInterviewPendingApplication(recruitment, applicant);
        roundMemberRepository.save(InterviewRoundMember.invite(round.getId(), application.getId()));
        InterviewSchedule movedSchedule = saveAssignedSchedule(application.getId(), slotB.getId(), round.getId());

        publishInTransaction(new InterviewUpdatedEvent(
                application.getId(), slotB.getId(), recruitment.getId(), movedSchedule.getId()));

        List<Notification> updatedNotifications = notificationRepository.findAll().stream()
                .filter(notification -> notification.getType() == NotificationType.INTERVIEW_UPDATED)
                .toList();

        assertThat(updatedNotifications).hasSize(1);
        Notification notification = updatedNotifications.get(0);
        assertThat(notification.getUserId()).isEqualTo(applicant.getId());
        assertThat(notification.getTitle()).contains(club.getName());
        assertThat(notification.getLinkUrl()).isEqualTo("/me/applications/" + application.getId());
    }

    @Test
    @DisplayName("라운드 취소 이벤트를 받으면 지원자에게 일정 조율이 취소됐다는 알림이 지원서 링크와 함께 생성된다")
    void 라운드_취소_시_INTERVIEW_CANCELLED_알림_생성() {
        Club club = saveActiveClub();
        User leader = saveUser("리더");
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);

        User applicant = saveUser("지원자");
        Application application = saveInterviewPendingApplication(recruitment, applicant);
        roundMemberRepository.save(InterviewRoundMember.invite(round.getId(), application.getId()));

        publishInTransaction(new InterviewCancelledEvent(round.getId(), List.of(application.getId())));

        List<Notification> cancelledNotifications = notificationRepository.findAll().stream()
                .filter(notification -> notification.getType() == NotificationType.INTERVIEW_CANCELLED)
                .toList();

        assertThat(cancelledNotifications).hasSize(1);
        Notification notification = cancelledNotifications.get(0);
        assertThat(notification.getUserId()).isEqualTo(applicant.getId());
        assertThat(notification.getTitle()).isEqualTo(club.getName() + " 면접 일정 조율이 취소되었어요");
        assertThat(notification.getBody())
                .isEqualTo("가능 시간 요청이 취소되었습니다. 이미 답했다면 그 답변은 쓰이지 않습니다");
        assertThat(notification.getLinkUrl()).isEqualTo("/me/applications/" + application.getId());
        assertThat(notification.getDedupKey())
                .isEqualTo("INTERVIEW_CANCELLED:r=" + round.getId() + ":a=" + application.getId());
    }

    @Test
    @DisplayName("같은 라운드의 취소 이벤트가 재발행되어도 INTERVIEW_CANCELLED 알림은 1건만 생성된다")
    void 같은_라운드_취소_재발행_시_알림_중복_없음() {
        Club club = saveActiveClub();
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);
        User applicant = saveUser("지원자");
        Application application = saveInterviewPendingApplication(recruitment, applicant);

        InterviewCancelledEvent sameRoundEvent = new InterviewCancelledEvent(round.getId(), List.of(application.getId()));
        publishInTransaction(sameRoundEvent);
        publishInTransaction(sameRoundEvent);

        assertThat(countNotifications(applicant, NotificationType.INTERVIEW_CANCELLED)).isEqualTo(1);
    }

    @Test
    @DisplayName("같은 InterviewUpdatedEvent 가 재발행되어도 INTERVIEW_UPDATED 알림은 dedup_key 로 1건만 생성된다")
    void 같은_슬롯_재발행_시_알림_중복_없음() {
        Club club = saveActiveClub();
        User leader = saveUser("리더");
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);
        InterviewSlot slot = saveSlot(round.getId());

        User applicant = saveUser("지원자");
        Application application = saveInterviewPendingApplication(recruitment, applicant);
        roundMemberRepository.save(InterviewRoundMember.invite(round.getId(), application.getId()));
        InterviewSchedule schedule = saveAssignedSchedule(application.getId(), slot.getId(), round.getId());

        InterviewUpdatedEvent sameSlotEvent = new InterviewUpdatedEvent(
                application.getId(), slot.getId(), recruitment.getId(), schedule.getId());
        publishInTransaction(sameSlotEvent);
        publishInTransaction(sameSlotEvent);

        List<Notification> updatedNotifications = notificationRepository.findAll().stream()
                .filter(notification -> notification.getType() == NotificationType.INTERVIEW_UPDATED)
                .toList();

        assertThat(updatedNotifications).hasSize(1);
    }

    @Test
    @DisplayName("리스너 내부에서 application 을 찾지 못해도 이벤트 발행 트랜잭션은 실패하지 않는다")
    void 지원을_찾지_못해도_발행_트랜잭션은_커밋된다() {
        // 존재하지 않는 applicationId — 리스너는 알림 생성을 생략해야 한다.
        assertThatCode(() -> publishInTransaction(
                new InterviewCancelledEvent(1L, List.of(999_999L))))
                .doesNotThrowAnyException();

        List<Notification> cancelledNotifications = notificationRepository.findAll().stream()
                .filter(notification -> notification.getType() == NotificationType.INTERVIEW_CANCELLED)
                .toList();
        assertThat(cancelledNotifications).isEmpty();
    }

    @Test
    @DisplayName("결과가 정해진(합격) 지원자에게는 INTERVIEW_SCHEDULED 알림을 만들지 않고 같은 라운드의 면접 대상에게만 만든다")
    void 결과가_정해진_지원자에게는_INTERVIEW_SCHEDULED_알림_생략() {
        Club club = saveActiveClub();
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);
        InterviewSlot slot = saveSlot(round.getId());

        User pendingApplicant = saveUser("면접대상");
        User acceptedApplicant = saveUser("합격자");
        Application pendingApplication = saveInterviewPendingApplication(recruitment, pendingApplicant);
        Application acceptedApplication =
                saveApplicationWithStatus(recruitment, acceptedApplicant, ApplicationStatus.ACCEPTED);
        for (Application application : List.of(pendingApplication, acceptedApplication)) {
            roundMemberRepository.save(InterviewRoundMember.invite(round.getId(), application.getId()));
            saveAssignedSchedule(application.getId(), slot.getId(), round.getId());
        }
        publishInTransaction(new InterviewScheduledEvent(round.getId(), Map.of(
                pendingApplication.getId(), slot.getId(), acceptedApplication.getId(), slot.getId())));

        assertThat(countNotifications(pendingApplicant, NotificationType.INTERVIEW_SCHEDULED)).isEqualTo(1);
        assertThat(countNotifications(acceptedApplicant, NotificationType.INTERVIEW_SCHEDULED)).isZero();
    }

    @Test
    @DisplayName("결과가 정해진(불합격) 지원자에게는 INTERVIEW_UPDATED 알림을 만들지 않고 같은 라운드의 면접 대상에게만 만든다")
    void 결과가_정해진_지원자에게는_INTERVIEW_UPDATED_알림_생략() {
        Club club = saveActiveClub();
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);
        InterviewSlot slotB = saveSlot(round.getId());

        User pendingApplicant = saveUser("면접대상");
        User rejectedApplicant = saveUser("불합격자");
        Application pendingApplication = saveInterviewPendingApplication(recruitment, pendingApplicant);
        Application rejectedApplication =
                saveApplicationWithStatus(recruitment, rejectedApplicant, ApplicationStatus.REJECTED);
        for (Application application : List.of(pendingApplication, rejectedApplication)) {
            roundMemberRepository.save(InterviewRoundMember.invite(round.getId(), application.getId()));
            InterviewSchedule movedSchedule = saveAssignedSchedule(application.getId(), slotB.getId(), round.getId());
            publishInTransaction(new InterviewUpdatedEvent(
                    application.getId(), slotB.getId(), recruitment.getId(), movedSchedule.getId()));
        }

        assertThat(countNotifications(pendingApplicant, NotificationType.INTERVIEW_UPDATED)).isEqualTo(1);
        assertThat(countNotifications(rejectedApplicant, NotificationType.INTERVIEW_UPDATED)).isZero();
    }

    @Test
    @DisplayName("결과가 정해진(합격) 지원자에게는 INTERVIEW_AVAILABILITY_REQUESTED 알림을 만들지 않고 같은 라운드의 면접 대상에게만 만든다")
    void 결과가_정해진_지원자에게는_INTERVIEW_AVAILABILITY_REQUESTED_알림_생략() {
        Club club = saveActiveClub();
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);

        User pendingApplicant = saveUser("면접대상");
        User acceptedApplicant = saveUser("합격자");
        Application pendingApplication = saveInterviewPendingApplication(recruitment, pendingApplicant);
        Application acceptedApplication =
                saveApplicationWithStatus(recruitment, acceptedApplicant, ApplicationStatus.ACCEPTED);
        for (Application application : List.of(pendingApplication, acceptedApplication)) {
            roundMemberRepository.save(InterviewRoundMember.invite(round.getId(), application.getId()));
        }
        publishInTransaction(new InterviewAvailabilityRequestedEvent(
                round.getId(), List.of(pendingApplication.getId(), acceptedApplication.getId()), 1));

        assertThat(countNotifications(pendingApplicant, NotificationType.INTERVIEW_AVAILABILITY_REQUESTED))
                .isEqualTo(1);
        assertThat(countNotifications(acceptedApplicant, NotificationType.INTERVIEW_AVAILABILITY_REQUESTED))
                .isZero();
    }

    @ParameterizedTest
    @EnumSource(value = RoundStatus.class, names = {"COLLECTING", "ASSIGNING", "CANCELLED"})
    @DisplayName("요청을 보내는 사이 라운드가 취소됐으면 INTERVIEW_AVAILABILITY_REQUESTED 알림을 만들지 않는다 — 다른 단계로 넘어간 것은 막지 않는다")
    void 취소된_라운드에는_INTERVIEW_AVAILABILITY_REQUESTED_알림_생략(RoundStatus statusWhenHandled) {
        Recruitment recruitment = saveRecruitment(saveActiveClub());
        InterviewRound round = roundRepository.save(InterviewRoundFixture.withStatus(
                recruitment.getId(), LocalDateTime.now().plusDays(3), null, statusWhenHandled));
        User applicant = saveUser("면접대상");
        Application application = saveInterviewPendingApplication(recruitment, applicant);
        roundMemberRepository.save(InterviewRoundMember.invite(round.getId(), application.getId()));

        publishInTransaction(new InterviewAvailabilityRequestedEvent(round.getId(), List.of(application.getId()), 1));

        assertThat(countNotifications(applicant, NotificationType.INTERVIEW_AVAILABILITY_REQUESTED))
                .isEqualTo(statusWhenHandled == RoundStatus.CANCELLED ? 0 : 1);
    }

    @Test
    @DisplayName("결과가 정해진(불합격) 지원자에게는 INTERVIEW_CANCELLED 알림을 만들지 않고 같은 라운드의 면접 대상에게만 만든다")
    void 결과가_정해진_지원자에게는_INTERVIEW_CANCELLED_알림_생략() {
        Club club = saveActiveClub();
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);

        User pendingApplicant = saveUser("면접대상");
        User rejectedApplicant = saveUser("불합격자");
        Application pendingApplication = saveInterviewPendingApplication(recruitment, pendingApplicant);
        Application rejectedApplication =
                saveApplicationWithStatus(recruitment, rejectedApplicant, ApplicationStatus.REJECTED);
        for (Application application : List.of(pendingApplication, rejectedApplication)) {
            roundMemberRepository.save(InterviewRoundMember.invite(round.getId(), application.getId()));
        }
        publishInTransaction(new InterviewCancelledEvent(
                round.getId(), List.of(pendingApplication.getId(), rejectedApplication.getId())));

        assertThat(countNotifications(pendingApplicant, NotificationType.INTERVIEW_CANCELLED)).isEqualTo(1);
        assertThat(countNotifications(rejectedApplicant, NotificationType.INTERVIEW_CANCELLED)).isZero();
    }

    @ParameterizedTest
    @EnumSource(value = NotificationType.class,
            names = {"INTERVIEW_AVAILABILITY_REQUESTED", "INTERVIEW_SCHEDULED", "INTERVIEW_CANCELLED"})
    @DisplayName("요청·확정·취소 알림은 탈퇴한 지원자와 삭제된 지원·모집·동아리를 건너뛰고 같은 라운드의 나머지에게는 간다")
    void 탈퇴자와_삭제된_대상은_건너뛰고_나머지는_받는다(NotificationType type) {
        Recruitment recruitment = saveRecruitment(saveActiveClub());
        InterviewRound round = saveCollectingRound(recruitment);
        InterviewSlot slot = saveSlot(round.getId());
        User remaining = saveUser("남은지원자");
        User withdrawn = saveUser("탈퇴자");
        User applicationDeleted = saveUser("지원삭제");
        User recruitmentDeleted = saveUser("모집삭제");
        User clubDeleted = saveUser("동아리삭제");
        Recruitment deletedRecruitment = saveRecruitment(saveActiveClub());
        Club deletedClub = saveActiveClub();
        Application deletedApplication = saveInterviewPendingApplication(recruitment, applicationDeleted);
        List<Long> applicationIds = List.of(
                saveInterviewPendingApplication(recruitment, remaining).getId(),
                saveInterviewPendingApplication(recruitment, withdrawn).getId(),
                deletedApplication.getId(),
                saveInterviewPendingApplication(deletedRecruitment, recruitmentDeleted).getId(),
                saveInterviewPendingApplication(saveRecruitment(deletedClub), clubDeleted).getId());
        softDelete("users", withdrawn.getId());
        softDelete("application", deletedApplication.getId());
        softDelete("recruitment", deletedRecruitment.getId());
        softDelete("club", deletedClub.getId());

        publishInTransaction(switch (type) {
            case INTERVIEW_AVAILABILITY_REQUESTED ->
                    new InterviewAvailabilityRequestedEvent(round.getId(), applicationIds, 1);
            case INTERVIEW_SCHEDULED -> new InterviewScheduledEvent(round.getId(), applicationIds.stream()
                    .collect(Collectors.toMap(Function.identity(), applicationId -> slot.getId())));
            default -> new InterviewCancelledEvent(round.getId(), applicationIds);
        });

        assertThat(notificationRepository.findAll()).extracting(Notification::getUserId, Notification::getType)
                .containsExactly(tuple(remaining.getId(), type));
    }

    @ParameterizedTest
    @ValueSource(classes = {Application.class, User.class, Recruitment.class, Club.class, InterviewSlot.class})
    @DisplayName("알림 대상 조회의 SQL 에 직접 적은 삭제 조건은 엔티티의 삭제 조건과 같다 — 엔티티 쪽이 바뀌면 SQL 도 함께 고친다")
    void 대상_조회의_삭제_조건은_엔티티와_같다(Class<?> entityType) {
        assertThat(entityType.getAnnotation(SQLRestriction.class).value()).isEqualTo("deleted_at IS NULL");
    }

    @Test
    @DisplayName("확정 알림은 사람마다 자기 슬롯의 시각과 중복 키를 담고, 그새 슬롯이 사라진 사람만 빠진다")
    void 확정_알림은_사람마다_자기_슬롯을_담는다() {
        Club club = saveActiveClub();
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);
        LocalDateTime firstStart = LocalDateTime.of(2027, 3, 2, 9, 5);
        InterviewSlot firstSlot = slotRepository.save(InterviewSlot.create(round.getId(), firstStart, firstStart.plusHours(1), 1));
        InterviewSlot secondSlot = slotRepository.save(InterviewSlot.create(
                round.getId(), firstStart.plusHours(5), firstStart.plusHours(6), 1));
        InterviewSlot deletedSlot = saveSlot(round.getId());
        softDelete("interview_slot", deletedSlot.getId());
        Application first = saveInterviewPendingApplication(recruitment, saveUser("첫째"));
        Application second = saveInterviewPendingApplication(recruitment, saveUser("둘째"));
        Application withoutSlot = saveInterviewPendingApplication(recruitment, saveUser("슬롯없음"));

        publishInTransaction(new InterviewScheduledEvent(round.getId(), Map.of(
                first.getId(), firstSlot.getId(), second.getId(), secondSlot.getId(),
                withoutSlot.getId(), deletedSlot.getId())));

        assertThat(notificationRepository.findAll())
                .extracting(Notification::getUserId, Notification::getTitle, Notification::getBody,
                        Notification::getLinkUrl, Notification::getDedupKey)
                .containsExactlyInAnyOrder(
                        tuple(first.getUser().getId(), club.getName() + " 면접 일정이 잡혔어요", "03/02 09:05",
                                "/me/applications/" + first.getId(),
                                "INTERVIEW_SCHEDULED:a=" + first.getId() + ":s=" + firstSlot.getId()),
                        tuple(second.getUser().getId(), club.getName() + " 면접 일정이 잡혔어요", "03/02 14:05",
                                "/me/applications/" + second.getId(),
                                "INTERVIEW_SCHEDULED:a=" + second.getId() + ":s=" + secondSlot.getId()));
    }

    @Test
    @DisplayName("같은 트랜잭션에서 바꾸고 아직 DB 에 쓰지 않은 라운드 마감·동아리 이름·지원 결과도 요청 알림에 그대로 반영된다")
    void 아직_쓰이지_않은_변경도_알림에_반영된다() {
        Club club = saveActiveClub();
        Recruitment recruitment = saveRecruitment(club);
        InterviewRound round = saveCollectingRound(recruitment);
        Application remaining = saveInterviewPendingApplication(recruitment, saveUser("남은지원자"));
        Application decided = saveInterviewPendingApplication(recruitment, saveUser("방금합격"));
        LocalDateTime newDeadline = LocalDateTime.now().plusDays(5).withHour(18).withMinute(30);

        transactionTemplate.executeWithoutResult(transactionStatus -> {
            roundRepository.findById(round.getId()).orElseThrow().updateDeadline(newDeadline, LocalDateTime.now());
            ReflectionTestUtils.setField(clubRepository.findById(club.getId()).orElseThrow(), "name", "새이름동아리");
            applicationRepository.findById(decided.getId()).orElseThrow()
                    .transitionTo(ApplicationStatus.ACCEPTED, true);
            eventPublisher.publishEvent(new InterviewAvailabilityRequestedEvent(
                    round.getId(), List.of(remaining.getId(), decided.getId()), 1));
        });

        assertThat(notificationRepository.findAll())
                .extracting(Notification::getUserId, Notification::getTitle, Notification::getBody)
                .containsExactly(tuple(remaining.getUser().getId(), "새이름동아리 면접 가능 시간을 선택해주세요",
                        newDeadline.format(DateTimeFormatter.ofPattern("MM/dd HH:mm")) + " 까지 선택해주세요"));
    }
}
