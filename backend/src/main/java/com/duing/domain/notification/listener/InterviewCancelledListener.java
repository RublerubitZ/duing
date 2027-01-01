package com.duing.domain.notification.listener;

import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.interview.event.InterviewCancelledEvent;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.InTransactionNotificationWriter;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 가능 시간 요청이 나간 라운드가 취소되면 요청받은 지원자에게 알림을 생성한다.
 *
 * <p>확정(SCHEDULED) 라운드는 취소할 수 없어 통보된 일정이 취소되는 일은 없다 — 그래서 "면접 일정이 취소"라고 쓰지 않는다.
 * 마감된 모집의 라운드도 취소되므로 다음 안내를 약속하지 않는다.
 */
@Component
@RequiredArgsConstructor
public class InterviewCancelledListener {

    private final InTransactionNotificationWriter notificationWriter;
    private final ApplicationRepository applicationRepository;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(InterviewCancelledEvent event) {
        notificationWriter.saveAllIfAbsent(applicationRepository
                .findInterviewNotificationTargets(event.applicationIds()).stream()
                .map(target -> new CreateNotificationCommand(
                        target.getUserId(),
                        NotificationType.INTERVIEW_CANCELLED,
                        target.getClubName() + " 면접 일정 조율이 취소되었어요",
                        "가능 시간 요청이 취소되었습니다. 이미 답했다면 그 답변은 쓰이지 않습니다",
                        "/me/applications/" + target.getApplicationId(),
                        Map.of("applicationId", target.getApplicationId(), "roundId", event.roundId()),
                        "INTERVIEW_CANCELLED:r=" + event.roundId() + ":a=" + target.getApplicationId()))
                .toList());
    }
}
