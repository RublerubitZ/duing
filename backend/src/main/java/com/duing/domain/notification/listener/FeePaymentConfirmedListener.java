package com.duing.domain.notification.listener;

import com.duing.domain.fee.entity.FeeStatus;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.event.FeePaymentConfirmedEvent;
import com.duing.domain.notification.service.InTransactionNotificationWriter;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
@RequiredArgsConstructor
public class FeePaymentConfirmedListener {

    private final InTransactionNotificationWriter notificationWriter;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(FeePaymentConfirmedEvent event) {
        if (event.newStatus() == FeeStatus.PAID) {
            // 자동매칭으로 확인된 납부는 운영자가 직접 기록한 게 아님을 알 수 있도록 문구를 달리한다(타입·dedupKey 는 동일).
            String title = event.autoMatched() ? "회비 납부가 자동으로 확인되었어요" : "회비 납부가 완료되었어요";
            String body = event.autoMatched()
                    ? event.billingPeriod() + " 회비가 자동으로 확인되었습니다"
                    : event.billingPeriod() + " 회비 완납 확인";
            notificationWriter.saveAllIfAbsent(List.of(new CreateNotificationCommand(
                    event.userId(), NotificationType.FEE_PAID_CONFIRMED,
                    title, body,
                    "/me/fees", Map.of("billId", event.billId()),
                    "FEE_PAID_CONFIRMED:b=" + event.billId())));
        } else if (event.newStatus() == FeeStatus.PARTIAL_PAID || event.newStatus() == FeeStatus.OVERDUE) {
            notificationWriter.saveAllIfAbsent(List.of(new CreateNotificationCommand(
                    event.userId(), NotificationType.FEE_PARTIAL_PAYMENT_CONFIRMED,
                    "회비 일부 납부가 확인되었어요", "남은 금액 " + event.remaining() + "원",
                    "/me/fees", Map.of("billId", event.billId(), "remaining", event.remaining()),
                    "FEE_PARTIAL_PAYMENT_CONFIRMED:p=" + event.paymentId())));
        }
        // PENDING/CANCELLED 은 납부 확인 알림 대상 아님
    }
}
