package com.duing.domain.clubregistration.service.dto.command;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.user.entity.College;
import java.util.List;

/** 신청서 원본 — 정규화·요건 검사는 ClubRegistrationRequirementPolicy 가 한다. memberCount 는 단과대만 쓴다. */
public record SubmitClubRegistrationCommand(
        Long requesterUserId,
        String name,
        ClubCategory category,
        boolean centralClub,
        String division,
        College college,
        String department,
        String tagline,
        String description,
        String logoUrl,
        Integer memberCount,
        List<ClubRegistrationMember> members,
        ClubRegistrationAdvisor advisor,
        boolean advisorConsentConfirmed,
        String bylawsText,
        boolean bylawsCoversMembership,
        boolean bylawsCoversOfficers,
        boolean bylawsCoversFinance,
        boolean privacyConsent,
        boolean provisionConsent,
        boolean noticeConsent,
        boolean sensitiveConsent
) {
}
