package com.duing.domain.notification.listener;

import com.duing.domain.interview.event.InterviewScheduledEvent;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.InterviewNotificationSender;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 면접 배정 완료 시 알림을 생성한다.
 */
@Component
@RequiredArgsConstructor
public class InterviewScheduledListener {

    private static final DateTimeFormatter SLOT_TIME_FORMATTER =
            DateTimeFormatter.ofPattern("MM/dd HH:mm");

    private final InterviewNotificationSender notificationSender;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(InterviewScheduledEvent event) {
        notificationSender.sendWithSlot(event.slotIdByApplicationId(), target -> new CreateNotificationCommand(
                target.userId(),
                NotificationType.INTERVIEW_SCHEDULED,
                target.clubName() + " 면접 일정이 잡혔어요",
                target.slotStartTime().format(SLOT_TIME_FORMATTER),
                "/me/applications/" + target.applicationId(),
                Map.of("applicationId", target.applicationId(), "slotId", target.slotId()),
                "INTERVIEW_SCHEDULED:a=" + target.applicationId() + ":s=" + target.slotId()));
    }
}
