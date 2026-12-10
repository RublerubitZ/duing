package com.duing.domain.recruitment.service.dto.query;

import com.duing.domain.recruitment.entity.RecruitmentClosedVia;

/** 운영진 전용 마감 경로 목록의 한 행(#1583) — 마감한 사람은 담지 않는다. JPQL 생성자 projection 순서와 1:1. */
public record RecruitmentClosedViaQuery(
        Long recruitmentId,
        RecruitmentClosedVia closedVia
) {
}
