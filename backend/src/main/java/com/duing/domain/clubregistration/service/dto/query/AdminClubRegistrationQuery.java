package com.duing.domain.clubregistration.service.dto.query;

import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.List;

/** 총동연 신청 자료(스펙 §7-2). 시각은 system regime 벽시계, 파기 예정 시각만 계산된 절대시각이다. */
public record AdminClubRegistrationQuery(
        Long registrationId,
        Long clubId,
        Requester requester,
        boolean centralClub,
        int memberCount,
        int minMembersRequired,
        List<ClubRegistrationMember> members,
        ClubRegistrationAdvisor advisor,
        boolean detailsUnavailable,
        boolean purged,
        boolean advisorConsentConfirmed,
        String bylawsText,
        boolean bylawsCoversMembership,
        boolean bylawsCoversOfficers,
        boolean bylawsCoversFinance,
        boolean sensitiveConsent,
        List<ClubRegistrationRequirementCheck> requirementChecks,
        LocalDateTime consentedAt,
        LocalDateTime reviewedAt,
        LocalDateTime purgedAt,
        Instant purgeScheduledAt
) {
    /** 신청자 — 탈퇴(soft delete)한 신청자는 null 이다(승인 뒤 회장이 바뀐 동아리에서만 생긴다). */
    public record Requester(Long id, String name, String studentId) {

        /** 개인정보라 값을 싣지 않는다 — 로그에 평문이 새지 않게. */
        @Override
        public String toString() {
            return "Requester[masked]";
        }
    }
}
