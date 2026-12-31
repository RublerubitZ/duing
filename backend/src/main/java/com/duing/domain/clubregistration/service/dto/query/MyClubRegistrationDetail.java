package com.duing.domain.clubregistration.service.dto.query;

import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.user.entity.College;
import java.util.List;

/**
 * 내 '최근 신청' 상세 — 현황 화면과 '다시 신청' 불러오기용. 동아리 기본 정보는 지금 동아리 행의 값이다.
 * members 는 중앙동아리만(단과대는 null). 암호문이 없거나(단과대 지도교수 없음), 파기 표시가 있거나(암호문이 남아 있어도),
 * 풀지 못하면 members·advisor 가 null 이다.
 */
public record MyClubRegistrationDetail(
        MyClubRegistrationSummary summary,
        ClubCategory category,
        String division,
        College college,
        String department,
        String tagline,
        String description,
        String logoUrl,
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
        boolean bylawsCoversFinance
) {
}
