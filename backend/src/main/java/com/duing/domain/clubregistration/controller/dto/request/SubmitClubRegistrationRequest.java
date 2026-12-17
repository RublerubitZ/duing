package com.duing.domain.clubregistration.controller.dto.request;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.service.ClubRegistrationRequirementPolicy;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.clubregistration.service.dto.command.SubmitClubRegistrationCommand;
import com.duing.domain.user.entity.College;
import jakarta.validation.constraints.NotNull;
import jakarta.validation.constraints.Size;
import java.util.List;

/**
 * 동아리 등록 신청서. 요건 검사는 ClubRegistrationRequirementPolicy 가 한다 — 여기서는 명단의 모양(배열·최대 300)만 본다.
 * Bean Validation 경로는 members[2] 처럼 0부터 세어 화면의 행 번호와 어긋나므로 원소 검사를 여기 두지 않는다(스펙 §5).
 */
public record SubmitClubRegistrationRequest(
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
        @NotNull(message = "명단은 배열이어야 합니다(단과대는 빈 배열).")
        @Size(max = ClubRegistrationRequirementPolicy.MAX_ROSTER_SIZE, message = "명단은 300명 이하여야 합니다.")
        List<MemberRequest> members,
        AdvisorRequest advisor,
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

    public record MemberRequest(String name, String studentId, String department, String phone,
                                ClubRegistrationOfficerRole officerRole) {

        /** 개인정보라 값을 싣지 않는다 — 검증 실패 메시지(거부 값의 toString)·로그에 평문이 새지 않게. */
        @Override
        public String toString() {
            return "MemberRequest[masked]";
        }
    }

    public record AdvisorRequest(String name, String department) {

        /** 개인정보라 값을 싣지 않는다 — 검증 실패 메시지(거부 값의 toString)·로그에 평문이 새지 않게. */
        @Override
        public String toString() {
            return "AdvisorRequest[masked]";
        }
    }

    public SubmitClubRegistrationCommand toCommand(Long requesterUserId) {
        // null 행은 그대로 넘긴다 — 정책이 '명단 n번째 행이 비어 있습니다'로 거른다(Stream#toList 는 null 원소를 허용한다).
        List<ClubRegistrationMember> commandMembers = members.stream()
                .map(member -> member == null ? null : new ClubRegistrationMember(member.name(), member.studentId(),
                        member.department(), member.phone(), member.officerRole()))
                .toList();
        ClubRegistrationAdvisor commandAdvisor = advisor == null
                ? null : new ClubRegistrationAdvisor(advisor.name(), advisor.department());
        return new SubmitClubRegistrationCommand(requesterUserId, name, category, centralClub, division, college,
                department, tagline, description, logoUrl, memberCount, commandMembers, commandAdvisor,
                advisorConsentConfirmed, bylawsText, bylawsCoversMembership, bylawsCoversOfficers,
                bylawsCoversFinance, privacyConsent, provisionConsent, noticeConsent, sensitiveConsent);
    }
}
