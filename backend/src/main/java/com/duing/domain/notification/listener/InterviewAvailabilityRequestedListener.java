package com.duing.domain.notification.listener;

import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.interview.entity.InterviewRound;
import com.duing.domain.interview.entity.RoundStatus;
import com.duing.domain.interview.event.InterviewAvailabilityRequestedEvent;
import com.duing.domain.interview.repository.InterviewRoundRepository;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.InTransactionNotificationWriter;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.time.format.DateTimeFormatter;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * Availability 요청(발송·재알림·Rule 2 재초대) 시 지원자에게 알림을 생성한다.
 * dedupKey 에 요청 회차(q)가 포함되어 회차마다 새 알림이 가고, 같은 회차의 중복 발행은 걸러진다 (스펙 §8).
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class InterviewAvailabilityRequestedListener {

    private static final DateTimeFormatter DEADLINE_FORMATTER =
            DateTimeFormatter.ofPattern("MM/dd HH:mm");

    private final InTransactionNotificationWriter notificationWriter;
    private final ApplicationRepository applicationRepository;
    private final InterviewRoundRepository interviewRoundRepository;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(InterviewAvailabilityRequestedEvent event) {
        InterviewRound round = interviewRoundRepository.findById(event.roundId())
                .orElse(null);
        if (round == null) {
            log.warn("INTERVIEW_AVAILABILITY_REQUESTED 알림 생략 — round 없음: roundId={}", event.roundId());
            return;
        }
        // 요청은 모두 COLLECTING 에서 나가고, 동시에 취소되면 버전 충돌로 요청 쪽 트랜잭션이 실패한다 — 정상 흐름에서는 걸리지 않는 방어다.
        if (round.getStatus() == RoundStatus.CANCELLED) {
            log.debug("INTERVIEW_AVAILABILITY_REQUESTED 알림 생략 — 취소된 라운드: roundId={}", event.roundId());
            return;
        }

        // 요청이 발화되는 라운드는 COLLECTING(발송 가드가 deadline 을 요구)이라 null 이 아닌 게 정상 —
        // 방어적으로 null 이면 마감 없이 본문을 구성한다.
        String body = round.getAvailabilityDeadline() == null
                ? "면접 가능 시간을 선택해주세요"
                : round.getAvailabilityDeadline().format(DEADLINE_FORMATTER) + " 까지 선택해주세요";

        notificationWriter.saveAllIfAbsent(applicationRepository
                .findInterviewNotificationTargets(event.applicationIds()).stream()
                .map(target -> new CreateNotificationCommand(
                        target.getUserId(),
                        NotificationType.INTERVIEW_AVAILABILITY_REQUESTED,
                        target.getClubName() + " 면접 가능 시간을 선택해주세요",
                        body,
                        "/me/applications/" + target.getApplicationId(),
                        Map.of("applicationId", target.getApplicationId(), "roundId", event.roundId()),
                        "INTERVIEW_AVAILABILITY_REQUESTED:r=" + event.roundId()
                                + ":a=" + target.getApplicationId() + ":q=" + event.requestSequence()))
                .toList());
    }
}
