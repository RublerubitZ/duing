package com.duing.domain.clubregistration.controller.dto.response;

import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.clubregistration.service.dto.query.AdminClubRegistrationQuery;
import com.duing.domain.clubregistration.service.dto.query.ClubRegistrationRequirementCheck;
import com.duing.global.time.TimeMapper;
import java.time.Instant;
import java.util.List;

/**
 * 총동연 신청 자료 응답 — 시각은 system regime → Instant(TIMEZONE.md). 명단·지도교수·요건 점검은 응답 전용 중첩 레코드로 옮긴다
 * (DTO 2계층 — BE-2 MyClubRegistrationDetailResponse 와 같은 방식). JSON 모양은 FE-4 AdminClubRegistration 그대로다.
 */
public record AdminClubRegistrationResponse(
        Long registrationId,
        Long clubId,
        RequesterResponse requester,
        boolean centralClub,
        int memberCount,
        int minMembersRequired,
        List<MemberResponse> members,
        AdvisorResponse advisor,
        boolean detailsUnavailable,
        boolean purged,
        boolean advisorConsentConfirmed,
        String bylawsText,
        boolean bylawsCoversMembership,
        boolean bylawsCoversOfficers,
        boolean bylawsCoversFinance,
        boolean sensitiveConsent,
        List<RequirementCheckResponse> requirementChecks,
        Instant consentedAt,
        Instant reviewedAt,
        Instant purgedAt,
        Instant purgeScheduledAt
) {
    public static AdminClubRegistrationResponse from(AdminClubRegistrationQuery registrationQuery) {
        AdminClubRegistrationQuery.Requester requester = registrationQuery.requester();
        return new AdminClubRegistrationResponse(
                registrationQuery.registrationId(),
                registrationQuery.clubId(),
                requester == null ? null : new RequesterResponse(requester.id(), requester.name(), requester.studentId()),
                registrationQuery.centralClub(),
                registrationQuery.memberCount(),
                registrationQuery.minMembersRequired(),
                registrationQuery.members() == null ? null
                        : registrationQuery.members().stream().map(MemberResponse::from).toList(),
                registrationQuery.advisor() == null ? null : AdvisorResponse.from(registrationQuery.advisor()),
                registrationQuery.detailsUnavailable(),
                registrationQuery.purged(),
                registrationQuery.advisorConsentConfirmed(),
                registrationQuery.bylawsText(),
                registrationQuery.bylawsCoversMembership(),
                registrationQuery.bylawsCoversOfficers(),
                registrationQuery.bylawsCoversFinance(),
                registrationQuery.sensitiveConsent(),
                registrationQuery.requirementChecks().stream().map(RequirementCheckResponse::from).toList(),
                TimeMapper.systemWallClockToInstant(registrationQuery.consentedAt()),
                TimeMapper.systemWallClockToInstant(registrationQuery.reviewedAt()),
                TimeMapper.systemWallClockToInstant(registrationQuery.purgedAt()),
                registrationQuery.purgeScheduledAt());
    }

    public record RequesterResponse(Long id, String name, String studentId) {

        /** 개인정보라 값을 싣지 않는다 — 로그에 평문이 새지 않게. */
        @Override
        public String toString() {
            return "RequesterResponse[masked]";
        }
    }

    public record MemberResponse(String name, String studentId, String department, String phone,
                                 ClubRegistrationOfficerRole officerRole) {

        static MemberResponse from(ClubRegistrationMember member) {
            return new MemberResponse(member.name(), member.studentId(), member.department(), member.phone(),
                    member.officerRole());
        }

        /** 개인정보라 값을 싣지 않는다 — 로그에 평문이 새지 않게. */
        @Override
        public String toString() {
            return "MemberResponse[masked]";
        }
    }

    public record AdvisorResponse(String name, String department) {

        static AdvisorResponse from(ClubRegistrationAdvisor advisor) {
            return new AdvisorResponse(advisor.name(), advisor.department());
        }

        /** 개인정보라 값을 싣지 않는다 — 로그에 평문이 새지 않게. */
        @Override
        public String toString() {
            return "AdvisorResponse[masked]";
        }
    }

    /** 요건 점검 한 줄 — key 는 MEMBERS/OFFICERS/ADVISOR/BYLAWS, result 는 MET/NOT_MET/PURGED/NOT_REQUIRED/UNAVAILABLE. */
    public record RequirementCheckResponse(ClubRegistrationRequirementCheck.Requirement key,
                                           ClubRegistrationRequirementCheck.Outcome result) {

        static RequirementCheckResponse from(ClubRegistrationRequirementCheck check) {
            return new RequirementCheckResponse(check.key(), check.result());
        }
    }
}
