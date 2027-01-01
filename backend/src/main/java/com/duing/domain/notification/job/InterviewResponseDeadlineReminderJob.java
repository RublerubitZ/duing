package com.duing.domain.notification.job;

import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.interview.entity.RoundMemberStatus;
import com.duing.domain.interview.entity.RoundStatus;
import com.duing.domain.interview.repository.InterviewRoundMemberRepository;
import com.duing.domain.interview.repository.UnansweredRoundMemberRow;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.notification.service.NotificationService;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.recruitment.service.ClosedRecruitmentPolicy;
import com.duing.global.time.TimeMapper;
import java.time.Clock;
import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;

/**
 * 매 정시(Asia/Seoul)에 실행되는 면접 가능시간 응답 마감 리마인더 잡.
 * 응답을 받는 중인 라운드의 마감이 23h ~ 25h 뒤일 때, 아직 답하지 않은 지원자에게 마감마다 한 번 알림을 보낸다.
 * 요청·다시 알림·이 알림을 {@link #RECENT_REQUEST_HOURS}시간 안에 받은 사람은 건너뛴다.
 * {@code duing.notification.jobs.enabled=true} 가 설정된 환경에서만 동작한다.
 */
@Component
@RequiredArgsConstructor
@Slf4j
@ConditionalOnProperty(prefix = "duing.notification.jobs", name = "enabled", havingValue = "true")
public class InterviewResponseDeadlineReminderJob {

    private static final int RECENT_REQUEST_HOURS = 12;
    private static final DateTimeFormatter DEADLINE_FORMATTER = DateTimeFormatter.ofPattern("MM/dd HH:mm");

    private final InterviewRoundMemberRepository interviewRoundMemberRepository;
    private final ApplicationRepository applicationRepository;
    private final NotificationRepository notificationRepository;
    private final NotificationService notificationService;
    private final Clock clock;

    @Scheduled(cron = "0 0 * * * *", zone = "Asia/Seoul")
    public void run() {
        LocalDateTime now = LocalDateTime.now(clock);
        List<UnansweredRoundMemberRow> targets = interviewRoundMemberRepository
                .findUnansweredWithDeadlineBetween(now.plusHours(23), now.plusHours(25));
        log.info("InterviewResponseDeadlineReminderJob start: targets={}", targets.size());
        if (targets.isEmpty()) {
            return;
        }

        Map<Long, Application> applicationById = applicationRepository
                .findAllWithRecruitmentAndClubByIdIn(targets.stream()
                        .map(UnansweredRoundMemberRow::getApplicationId)
                        .collect(Collectors.toSet())).stream()
                .collect(Collectors.toMap(Application::getId, Function.identity()));

        // 알림 created_at 은 JVM 벽시계(운영 UTC)라 now(KST)로 경계를 만들면 9시간 어긋난다.
        LocalDateTime recentRequestSince = TimeMapper.systemNow(clock).minusHours(RECENT_REQUEST_HOURS);
        int created = 0;
        for (UnansweredRoundMemberRow target : targets) {
            Application application = applicationById.get(target.getApplicationId());
            // null = 탈퇴한 지원자의 지원 — 위 조회가 지원자를 조인해 빠진다.
            if (application == null
                    || application.getStatus() != ApplicationStatus.INTERVIEW_PENDING
                    || ClosedRecruitmentPolicy.isClosed(application.getRecruitment())) {
                continue;
            }
            try {
                if (remind(target, application, recentRequestSince)) {
                    created++;
                }
            } catch (Exception failure) {
                log.warn("면접 응답 마감 알림 실패: roundId={}, applicationId={}",
                        target.getRoundId(), target.getApplicationId(), failure);
            }
        }
        log.info("InterviewResponseDeadlineReminderJob done: created={}", created);
    }

    private boolean remind(UnansweredRoundMemberRow target, Application application,
                           LocalDateTime recentRequestSince) {
        Long applicantId = application.getUser().getId();
        // InterviewAvailabilityRequestedListener 의 dedupKey 와 같은 접두 — 끝의 ':' 가 a=1 과 a=12 를 가른다.
        String requestKeyPrefix = "INTERVIEW_AVAILABILITY_REQUESTED:r=" + target.getRoundId()
                + ":a=" + application.getId() + ":";
        if (notificationRepository.existsByUserIdAndDedupKeyStartingWithAndCreatedAtGreaterThanEqual(
                applicantId, requestKeyPrefix, recentRequestSince)) {
            return false;
        }
        // 대상 조회 뒤 답했거나, 라운드가 취소됐거나, 마감이 바뀐 사람을 거른다 — 취소는 멤버 상태를 바꾸지 않아 라운드도 본다.
        boolean stillWaiting = interviewRoundMemberRepository
                .findVisibleMembershipByApplicationId(application.getId())
                .filter(membership -> membership.member().getStatus() == RoundMemberStatus.INVITED
                        && membership.round().getId().equals(target.getRoundId())
                        && membership.round().getStatus() == RoundStatus.COLLECTING
                        && target.getAvailabilityDeadline().equals(membership.round().getAvailabilityDeadline()))
                .isPresent();
        if (!stillWaiting) {
            return false;
        }
        return notificationService.createIfAbsent(new CreateNotificationCommand(
                applicantId,
                NotificationType.INTERVIEW_AVAILABILITY_REQUESTED,
                application.getRecruitment().getClub().getName() + " 면접 시간 응답 마감 하루 전",
                target.getAvailabilityDeadline().format(DEADLINE_FORMATTER) + " 까지 면접 가능 시간을 선택해주세요",
                "/me/applications/" + application.getId(),
                Map.of("applicationId", application.getId(), "roundId", target.getRoundId()),
                requestKeyPrefix + "d=" + target.getAvailabilityDeadline()));
    }
}
