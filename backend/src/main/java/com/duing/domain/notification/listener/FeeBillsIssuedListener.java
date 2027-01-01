package com.duing.domain.notification.listener;

import com.duing.domain.fee.entity.FeeStatus;
import com.duing.domain.fee.repository.FeeBillRepository;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.event.FeeBillsIssuedEvent;
import com.duing.domain.notification.service.InTransactionNotificationWriter;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
@RequiredArgsConstructor
public class FeeBillsIssuedListener {

    private final FeeBillRepository feeBillRepository;
    private final InTransactionNotificationWriter notificationWriter;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(FeeBillsIssuedEvent event) {
        String title = event.clubName() + " 회비가 청구되었어요";
        String body = event.billingPeriod() + " · 마감 " + event.dueDate();

        // 이미 알림이 있는 청구는 저장기가 건너뛴다 — 같은 회차를 다시 발행해도 새 청구의 회원만 받는다.
        notificationWriter.saveAllIfAbsent(feeBillRepository
                .findByFeePolicyIdAndBillingStartDateAndStatusNot(
                        event.feePolicyId(), event.billingStartDate(), FeeStatus.CANCELLED).stream()
                .map(bill -> new CreateNotificationCommand(
                        bill.getUserId(), NotificationType.FEE_BILL_ISSUED, title, body, "/me/fees",
                        Map.of("clubId", event.clubId(), "billId", bill.getId()),
                        "FEE_BILL_ISSUED:b=" + bill.getId()))
                .toList());
    }
}
