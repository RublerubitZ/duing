package com.duing.domain.clubregistration.service.dto.query;

/** 총동연 신청 자료의 요건 점검 한 줄(스펙 §7-2). JSON 은 { key, result } 다. */
public record ClubRegistrationRequirementCheck(Requirement key, Outcome result) {

    public enum Requirement {
        MEMBERS,
        OFFICERS,
        ADVISOR,
        BYLAWS
    }

    public enum Outcome {
        MET,
        NOT_MET,
        /** 보관기간이 지나 명단·임원·지도교수를 파기해 판정할 자료가 없다. */
        PURGED,
        /** 단과대 동아리의 선택 항목. */
        NOT_REQUIRED,
        /** 명단·지도교수 암호문을 풀지 못해(detailsUnavailable) 판정할 수 없다 — 총동연이 '미충족'으로 오해해 반려하지 않게 따로 둔다. */
        UNAVAILABLE
    }
}
