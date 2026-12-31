package com.duing.domain.clubregistration.listener;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.clubregistration.event.ClubRegistrationResult;
import com.duing.domain.clubregistration.event.ClubRegistrationReviewedEvent;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.global.monitoring.event.ClubStatusChangedEvent;
import com.duing.global.time.TimeMapper;
import java.time.Clock;
import java.time.LocalDateTime;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;

/**
 * 총동연의 동아리 상태 변경을 학생 신청 자료에 옮겨 적는다(동아리 등록 신청 스펙 §7-2).
 *
 * <p>동기 리스너라 {@code GeneralClubService#updateStatus} 의 트랜잭션 안에서 돈다 — 동아리를 잠근 뒤 신청 자료를 잠가
 * 잠금 순서(club → club_registration)가 학생 쪽 취소·다시 신청과 같다. 동아리 서비스가 신청 서비스를 부르지 않도록(순환 의존 방지)
 * 기존 운영 이벤트를 구독한다. 승인 대기를 떠날 때(승인·반려)만 심사 시각을 쓰고 결과 이벤트를 낸다. 반려 뒤 재심사
 * (REJECTED → PENDING_APPROVAL)는 심사 시각을 지운다 — 그래야 파기 잡이 심사 중인 명단을 지우지 않는다. 다른 전이는 건드리지 않는다.
 */
@Component
@RequiredArgsConstructor
public class ClubRegistrationReviewRecorder {

    private final ClubRegistrationRepository clubRegistrationRepository;
    private final ApplicationEventPublisher eventPublisher;
    // 저장 존 벽시계용 — 무클럭 now() 는 ClocklessNowGuardTest 가 막는다.
    private final Clock clock;

    @EventListener
    public void onClubStatusChanged(ClubStatusChangedEvent event) {
        boolean leavesPending = event.previousStatus() == ClubStatus.PENDING_APPROVAL
                && (event.nextStatus() == ClubStatus.ACTIVE || event.nextStatus() == ClubStatus.REJECTED);
        boolean returnsToPending = event.previousStatus() == ClubStatus.REJECTED
                && event.nextStatus() == ClubStatus.PENDING_APPROVAL;
        if (!leavesPending && !returnsToPending) {
            return;
        }
        // 총동연이 직접 만든 동아리는 신청 자료가 없다 — 그대로 지나간다.
        clubRegistrationRepository.findByClubIdForUpdate(event.clubId()).ifPresent(registration -> {
            if (returnsToPending) {
                registration.clearReviewed();
                return;
            }
            // system regime 벽시계(TIMEZONE.md) — 신청 자료의 다른 시각 칸(created_at·cancelled_at·pii_purged_at)과 같은 TimeMapper.systemNow(clock).
            LocalDateTime reviewedAt = TimeMapper.systemNow(clock);
            registration.markReviewed(reviewedAt);
            eventPublisher.publishEvent(new ClubRegistrationReviewedEvent(
                    registration.getId(),
                    event.clubId(),
                    registration.getRequesterUserId(),
                    event.clubName(),
                    event.nextStatus() == ClubStatus.ACTIVE ? ClubRegistrationResult.APPROVED : ClubRegistrationResult.REJECTED,
                    reviewedAt));
        });
    }
}
