package com.duing.domain.notification.listener;

import com.duing.domain.clubregistration.event.ClubRegistrationSubmittedEvent;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.NotificationService;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import java.util.Map;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/** 동아리 등록 신청 접수 → 총동연 전원(스펙 §7-4). 제출이 롤백되면 알림이 없다(AFTER_COMMIT). 본문은 동아리 이름뿐이다. */
@Component
@RequiredArgsConstructor
@Slf4j
public class ClubRegistrationReceivedListener {

    private final UserRepository userRepository;
    private final NotificationService notificationService;

    @TransactionalEventListener(phase = TransactionPhase.AFTER_COMMIT)
    public void handle(ClubRegistrationSubmittedEvent event) {
        String dedupKey = "CLUB_REGISTRATION_RECEIVED:r=" + event.registrationId();
        String linkUrl = "/admin/clubs/" + event.clubId();
        // 총동연(ADMIN)은 극소수 — createIfAbsent loop 로 충분하다(FederationInquiryReceivedListener 전례).
        userRepository.findAllByRole(UserRole.ADMIN).forEach(admin -> {
            try {
                notificationService.createIfAbsent(new CreateNotificationCommand(
                        admin.getId(),
                        NotificationType.CLUB_REGISTRATION_RECEIVED,
                        "새 동아리 등록 신청이 접수됐어요",
                        event.clubName(),
                        linkUrl,
                        Map.of("clubId", event.clubId(), "registrationId", event.registrationId()),
                        dedupKey));
            } catch (Exception failure) {
                log.warn("CLUB_REGISTRATION_RECEIVED 알림 실패: adminId={}, registrationId={}",
                        admin.getId(), event.registrationId(), failure);
            }
        });
    }
}
