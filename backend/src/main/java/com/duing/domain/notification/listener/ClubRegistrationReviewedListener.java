package com.duing.domain.notification.listener;

import com.duing.domain.clubregistration.event.ClubRegistrationResult;
import com.duing.domain.clubregistration.event.ClubRegistrationReviewedEvent;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.NotificationService;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.global.time.TimeMapper;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 등록 신청 승인·반려 → 신청자(스펙 §7-4). 신청 자료를 다시 읽지 않고 이벤트 값만 쓴다. 반려 사유는 화면에서 보여 주고 알림에 싣지 않는다.
 * 재심사 뒤 다시 승인·반려되면 심사 시각이 달라 새 알림이 된다(dedup 키의 t).
 */
@Component
@RequiredArgsConstructor
@Slf4j
public class ClubRegistrationReviewedListener {

    private final NotificationService notificationService;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void handle(ClubRegistrationReviewedEvent event) {
        boolean approved = event.result() == ClubRegistrationResult.APPROVED;
        NotificationType type = approved
                ? NotificationType.CLUB_REGISTRATION_APPROVED
                : NotificationType.CLUB_REGISTRATION_REJECTED;
        // reviewedAt 은 system regime 벽시계 — 절대시각으로 바꿔 epoch 초를 키에 넣는다.
        long reviewedEpochSecond = TimeMapper.systemWallClockToInstant(event.reviewedAt()).getEpochSecond();
        try {
            notificationService.createIfAbsent(new CreateNotificationCommand(
                    event.requesterId(),
                    type,
                    approved ? "동아리 등록 신청이 승인됐어요" : "동아리 등록 신청이 반려됐어요",
                    event.clubName(),
                    "/me/club-registration",
                    Map.of("clubId", event.clubId(), "registrationId", event.registrationId()),
                    type.name() + ":r=" + event.registrationId() + ":t=" + reviewedEpochSecond));
        } catch (Exception failure) {
            log.warn("{} 알림 실패: registrationId={}", type, event.registrationId(), failure);
        }
    }
}
