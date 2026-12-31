package com.duing.domain.clubregistration.controller.dto.response;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.clubregistration.service.dto.query.MyClubRegistrationSummary;
import com.duing.global.time.TimeMapper;
import java.time.Instant;

/** 시각은 Event Time — club_registration 칸이 system regime 이라 systemWallClockToInstant 로 바꾼다(TIMEZONE.md). */
public record MyClubRegistrationSummaryResponse(
        Long registrationId,
        Long clubId,
        String clubName,
        boolean centralClub,
        ClubStatus status,
        String rejectionReason,
        Instant submittedAt,
        Instant reviewedAt
) {

    public static MyClubRegistrationSummaryResponse from(MyClubRegistrationSummary summary) {
        return new MyClubRegistrationSummaryResponse(summary.registrationId(), summary.clubId(), summary.clubName(),
                summary.centralClub(), summary.status(), summary.rejectionReason(),
                TimeMapper.systemWallClockToInstant(summary.submittedAt()),
                TimeMapper.systemWallClockToInstant(summary.reviewedAt()));
    }
}
