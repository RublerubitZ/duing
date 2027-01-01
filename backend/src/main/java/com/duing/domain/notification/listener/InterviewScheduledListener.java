package com.duing.domain.notification.listener;

import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.interview.entity.InterviewSlot;
import com.duing.domain.interview.event.InterviewScheduledEvent;
import com.duing.domain.interview.repository.InterviewSlotRepository;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.InTransactionNotificationWriter;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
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

    private final InTransactionNotificationWriter notificationWriter;
    private final ApplicationRepository applicationRepository;
    private final InterviewSlotRepository interviewSlotRepository;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(InterviewScheduledEvent event) {
        Map<Long, Long> slotIdByApplicationId = event.slotIdByApplicationId();
        Map<Long, InterviewSlot> slotById = interviewSlotRepository
                .findAllById(Set.copyOf(slotIdByApplicationId.values())).stream()
                .collect(Collectors.toMap(InterviewSlot::getId, Function.identity()));

        notificationWriter.saveAllIfAbsent(applicationRepository
                .findInterviewNotificationTargets(slotIdByApplicationId.keySet()).stream()
                .filter(target -> slotById.containsKey(slotIdByApplicationId.get(target.getApplicationId())))
                .map(target -> {
                    InterviewSlot slot = slotById.get(slotIdByApplicationId.get(target.getApplicationId()));
                    return new CreateNotificationCommand(
                            target.getUserId(),
                            NotificationType.INTERVIEW_SCHEDULED,
                            target.getClubName() + " 면접 일정이 잡혔어요",
                            slot.getStartTime().format(SLOT_TIME_FORMATTER),
                            "/me/applications/" + target.getApplicationId(),
                            Map.of("applicationId", target.getApplicationId(), "slotId", slot.getId()),
                            "INTERVIEW_SCHEDULED:a=" + target.getApplicationId() + ":s=" + slot.getId());
                })
                .toList());
    }
}
