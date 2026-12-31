package com.duing.domain.clubregistration.controller.dto.response;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.clubregistration.service.dto.query.MyClubRegistrationDetail;
import com.duing.domain.clubregistration.service.dto.query.MyClubRegistrationSummary;
import com.duing.domain.user.entity.College;
import com.duing.global.time.TimeMapper;
import java.time.Instant;
import java.util.List;

/** 요약 필드 + 상세 필드를 한 단계로 펼친다(프론트 계약). 시각은 system regime → Instant(TIMEZONE.md). */
public record MyClubRegistrationDetailResponse(
        Long registrationId,
        Long clubId,
        String clubName,
        boolean centralClub,
        ClubStatus status,
        String rejectionReason,
        Instant submittedAt,
        Instant reviewedAt,
        ClubCategory category,
        String division,
        College college,
        String department,
        String tagline,
        String description,
        String logoUrl,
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
        boolean bylawsCoversFinance
) {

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

    public static MyClubRegistrationDetailResponse from(MyClubRegistrationDetail detail) {
        MyClubRegistrationSummary summary = detail.summary();
        return new MyClubRegistrationDetailResponse(summary.registrationId(), summary.clubId(), summary.clubName(),
                summary.centralClub(), summary.status(), summary.rejectionReason(),
                TimeMapper.systemWallClockToInstant(summary.submittedAt()),
                TimeMapper.systemWallClockToInstant(summary.reviewedAt()),
                detail.category(), detail.division(), detail.college(), detail.department(), detail.tagline(),
                detail.description(), detail.logoUrl(), detail.memberCount(), detail.minMembersRequired(),
                detail.members() == null ? null : detail.members().stream().map(MemberResponse::from).toList(),
                detail.advisor() == null ? null : AdvisorResponse.from(detail.advisor()),
                detail.detailsUnavailable(), detail.purged(), detail.advisorConsentConfirmed(), detail.bylawsText(),
                detail.bylawsCoversMembership(), detail.bylawsCoversOfficers(), detail.bylawsCoversFinance());
    }
}
