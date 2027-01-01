package com.duing.domain.notification.listener;

import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.event.FederationInquiryAnsweredEvent;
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
public class FederationInquiryAnsweredListener {

    private final InTransactionNotificationWriter notificationWriter;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(FederationInquiryAnsweredEvent event) {
        notificationWriter.saveAllIfAbsent(List.of(new CreateNotificationCommand(
                event.authorId(),
                NotificationType.FEDERATION_INQUIRY_ANSWERED,
                "총동연 문의에 답변이 등록됐어요",
                event.inquiryTitle(),
                "/me/inquiries/" + event.inquiryId(),
                Map.of("inquiryId", event.inquiryId()),
                "FEDERATION_INQUIRY_ANSWERED:i=" + event.inquiryId() + ":a=" + event.answerId())));
    }
}
