package com.duing.domain.notification.listener;

import com.duing.domain.interview.event.InterviewUpdatedEvent;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.InterviewNotificationSender;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 면접 일정 변경 시 알림을 생성한다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class InterviewUpdatedListener {

    private static final DateTimeFormatter SLOT_TIME_FORMATTER =
            DateTimeFormatter.ofPattern("MM/dd HH:mm");

    private final InterviewNotificationSender notificationSender;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(InterviewUpdatedEvent event) {
        if (event.slotId() == null) {
            log.debug("InterviewUpdatedEvent with null slotId — slotId 없음, 알림 생략");
            return;
        }
        // 일정 행 id 를 넣는다 — 옮길 때마다 새 행이라 왕복(A→B→A→B)의 마지막 B 도 새 키이고, 같은 이벤트를 다시 받으면 같은 키다.
        // 한 행이 가리키는 시각은 바뀌지 않는다 — 배정이 있는 슬롯은 시간 변경이 막혀 있다(GeneralInterviewSlotService#updateSlot).
        String dedupKey = "INTERVIEW_UPDATED:a=" + event.applicationId() + ":s=" + event.slotId()
                + ":sch=" + event.scheduleId();

        notificationSender.sendWithSlot(Map.of(event.applicationId(), event.slotId()), target -> new CreateNotificationCommand(
                target.userId(),
                NotificationType.INTERVIEW_UPDATED,
                target.clubName() + " 면접 일정이 변경되었어요",
                target.slotStartTime().format(SLOT_TIME_FORMATTER) + "으로 일정이 변경되었습니다",
                "/me/applications/" + event.applicationId(),
                Map.of("applicationId", event.applicationId(), "slotId", event.slotId()),
                dedupKey));
    }
}
