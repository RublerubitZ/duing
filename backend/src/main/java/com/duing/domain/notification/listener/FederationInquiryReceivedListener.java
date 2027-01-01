package com.duing.domain.notification.listener;

import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.event.FederationInquiryReceivedEvent;
import com.duing.domain.notification.service.InTransactionNotificationWriter;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
@RequiredArgsConstructor
public class FederationInquiryReceivedListener {

    private final UserRepository userRepository;
    private final InTransactionNotificationWriter notificationWriter;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(FederationInquiryReceivedEvent event) {
        String dedupKey = "FEDERATION_INQUIRY_RECEIVED:i=" + event.inquiryId();
        String linkUrl = "/admin/inquiries/" + event.inquiryId();
        notificationWriter.saveAllIfAbsent(userRepository.findAllByRole(UserRole.ADMIN).stream()
                .map(admin -> new CreateNotificationCommand(
                        admin.getId(),
                        NotificationType.FEDERATION_INQUIRY_RECEIVED,
                        "새 1:1 문의가 접수됐어요",
                        event.inquiryTitle(),
                        linkUrl,
                        Map.of("inquiryId", event.inquiryId()),
                        dedupKey))
                .toList());
    }
}
