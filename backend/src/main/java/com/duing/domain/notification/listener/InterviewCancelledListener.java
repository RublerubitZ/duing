package com.duing.domain.notification.listener;

import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.interview.event.InterviewCancelledEvent;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.NotificationService;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 가능 시간 요청이 나간 라운드가 취소되면 요청받은 지원자에게 알림을 생성한다.
 *
 * <p>확정(SCHEDULED) 라운드는 취소할 수 없어 통보된 일정이 취소되는 일은 없다 — 그래서 "면접 일정이 취소"라고 쓰지 않는다.
 * 마감된 모집의 라운드도 취소되므로 다음 안내를 약속하지 않는다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class InterviewCancelledListener {

    private final NotificationService notificationService;
    private final ApplicationRepository applicationRepository;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    @Transactional(propagation = Propagation.REQUIRES_NEW)
    public void handle(InterviewCancelledEvent event) {
        try {
            Application application = applicationRepository.findWithRecruitmentAndClubById(event.applicationId())
                    .orElse(null);
            if (application == null) {
                log.warn("INTERVIEW_CANCELLED 알림 생략 — application 없음: applicationId={}",
                        event.applicationId());
                return;
            }
            // 결과가 정해진 지원자에게는 면접 단계가 없다 — 지원자 화면(ApplicantInterviewPhase)·하루 전 리마인더와 같은 기준.
            if (application.getStatus() != ApplicationStatus.INTERVIEW_PENDING) {
                log.debug("INTERVIEW_CANCELLED 알림 생략 — 결과가 정해진 지원: applicationId={}, status={}",
                        event.applicationId(), application.getStatus());
                return;
            }

            Long userId = application.getUser().getId();
            String clubName = application.getRecruitment().getClub().getName();

            String dedupKey = "INTERVIEW_CANCELLED:r=" + event.roundId() + ":a=" + event.applicationId();
            String title = clubName + " 면접 일정 조율이 취소되었어요";
            String body = "가능 시간 요청이 취소되었습니다. 이미 답했다면 그 답변은 쓰이지 않습니다";
            String linkUrl = "/me/applications/" + event.applicationId();

            notificationService.createIfAbsent(new CreateNotificationCommand(
                    userId,
                    NotificationType.INTERVIEW_CANCELLED,
                    title,
                    body,
                    linkUrl,
                    Map.of("applicationId", event.applicationId(), "roundId", event.roundId()),
                    dedupKey));
        } catch (Exception failure) {
            log.warn("INTERVIEW_CANCELLED 알림 처리 실패: roundId={}, applicationId={}",
                    event.roundId(), event.applicationId(), failure);
        }
    }
}
