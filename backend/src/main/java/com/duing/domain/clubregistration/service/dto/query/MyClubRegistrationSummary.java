package com.duing.domain.clubregistration.service.dto.query;

import com.duing.domain.club.entity.ClubStatus;
import java.time.LocalDateTime;

/** 내 '최근 신청' 요약 — 명단을 복호화하지 않는다(마이페이지 카드·화면 분기용). centralClub 은 제출 당시 값이다. */
public record MyClubRegistrationSummary(
        Long registrationId,
        Long clubId,
        String clubName,
        boolean centralClub,
        ClubStatus status,
        String rejectionReason,
        LocalDateTime submittedAt,
        LocalDateTime reviewedAt
) {
}
