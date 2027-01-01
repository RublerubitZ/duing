package com.duing.domain.notification.listener;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.favorite.repository.ClubFavoriteRepository;
import com.duing.domain.notification.event.RecruitmentOpenedEvent;
import com.duing.domain.notification.service.InTransactionNotificationWriter;
import com.duing.domain.notification.support.RecruitmentOpenedNotification;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

@Component
@RequiredArgsConstructor
@Slf4j
public class RecruitmentOpenedListener {

    private final InTransactionNotificationWriter notificationWriter;
    private final ClubFavoriteRepository clubFavoriteRepository;
    private final ClubRepository clubRepository;

    @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
    public void handle(RecruitmentOpenedEvent event) {
        // 배치 경로는 후보 SQL(RecruitmentRepository#findDeadlineNotificationCandidates)의
        // c.status = 'ACTIVE' 가 같은 규칙을 건다 — 두 경로 모두 ACTIVE 동아리만 발송한다.
        if (!clubRepository.existsByIdAndStatus(event.clubId(), ClubStatus.ACTIVE)) {
            log.debug("모집 오픈 알림 스킵 — 동아리가 운영 중이 아님. recruitmentId={}, clubId={}",
                    event.recruitmentId(), event.clubId());
            return;
        }

        notificationWriter.saveAllIfAbsent(clubFavoriteRepository.findUserIdsByClubId(event.clubId()).stream()
                .map(userId -> RecruitmentOpenedNotification.commandFor(userId, event))
                .toList());
    }
}
