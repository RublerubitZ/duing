package com.duing.domain.recruitment.controller.dto.response;

import com.duing.domain.recruitment.entity.RecruitmentClosedVia;
import com.duing.domain.recruitment.service.dto.query.RecruitmentClosedViaQuery;

/**
 * 운영진 화면의 마감 경로(#1583). 운영진 화면은 경로만 보인다 — 마감한 사람 id·이름은 싣지 않는다(총동연 상세만 이름).
 */
public record RecruitmentClosedViaResponse(
        Long recruitmentId,
        RecruitmentClosedVia closedVia
) {
    public static RecruitmentClosedViaResponse from(RecruitmentClosedViaQuery closedViaQuery) {
        return new RecruitmentClosedViaResponse(closedViaQuery.recruitmentId(), closedViaQuery.closedVia());
    }
}
