package com.duing.domain.notification.listener;

import com.duing.domain.clubregistration.event.ClubRegistrationSubmittedEvent;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.InTransactionNotificationWriter;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** 동아리 등록 신청 접수 → 총동연 전원(스펙 §7-4). 제출과 한 트랜잭션에서 저장해 제출이 롤백되면 알림도 없다. 본문은 동아리 이름뿐이다. */
@Component
@RequiredArgsConstructor
public class ClubRegistrationReceivedListener {

    private final UserRepository userRepository;
    private final InTransactionNotificationWriter notificationWriter;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(ClubRegistrationSubmittedEvent event) {
        String dedupKey = "CLUB_REGISTRATION_RECEIVED:r=" + event.registrationId();
        String linkUrl = "/admin/clubs/" + event.clubId();
        notificationWriter.saveAllIfAbsent(userRepository.findAllByRole(UserRole.ADMIN).stream()
                .map(admin -> new CreateNotificationCommand(
                        admin.getId(),
                        NotificationType.CLUB_REGISTRATION_RECEIVED,
                        "새 동아리 등록 신청이 접수됐어요",
                        event.clubName(),
                        linkUrl,
                        Map.of("clubId", event.clubId(), "registrationId", event.registrationId()),
                        dedupKey))
                .toList());
    }
}
