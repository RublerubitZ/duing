package com.duing.domain.notification.listener;

import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.event.FeeBillsOverdueEvent;
import com.duing.domain.notification.service.NotificationService;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
@RequiredArgsConstructor
@Slf4j
public class FeeBillOverdueListener {

    private final NotificationService notificationService;

    // 이 메서드에 @Transactional 을 붙이지 않는다 — 커밋이 try 바깥으로 나간다(FeeBillsIssuedListener 주석 참고).
    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void handle(FeeBillsOverdueEvent event) {
        try {
            notificationService.createAllIfAbsent(event.overdueBills().stream()
                    .map(overdueBill -> new CreateNotificationCommand(
                            overdueBill.userId(), NotificationType.FEE_BILL_OVERDUE,
                            "회비가 연체되었어요", overdueBill.billingPeriod() + " 회비 납부 기한이 지났어요",
                            "/me/fees", Map.of("billId", overdueBill.billId()),
                            "FEE_BILL_OVERDUE:b=" + overdueBill.billId()))
                    .toList());
        } catch (Exception failure) {
            log.warn("회비 연체 알림 실패: count={}", event.overdueBills().size(), failure);
        }
    }
}
