package com.duing.domain.clubregistration.event;

import java.time.LocalDateTime;

/**
 * 학생 신청 동아리가 승인 대기를 떠났다(승인·반려). 동기 리스너가 상태 변경 트랜잭션 안에서 발행하고, 결과 알림은 커밋 직전에 같은 트랜잭션에 저장된다 —
 * 알림 쪽은 신청 자료를 다시 읽지 않는다(스펙 §7-2). reviewedAt 은 system regime 벽시계(TIMEZONE.md).
 */
public record ClubRegistrationReviewedEvent(
        Long registrationId,
        Long clubId,
        Long requesterId,
        String clubName,
        ClubRegistrationResult result,
        LocalDateTime reviewedAt
) {
}
