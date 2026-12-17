package com.duing.domain.clubregistration.service.dto;

import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** 명단 한 행(이름·학번·학과·전화번호 + 임원 표시, 임원이 아니면 null). */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ClubRegistrationMember(String name, String studentId, String department, String phone,
                                     ClubRegistrationOfficerRole officerRole) {

    /** 개인정보라 값을 싣지 않는다 — 검증 실패 메시지·로그에 평문이 새지 않게. */
    @Override
    public String toString() {
        return "ClubRegistrationMember[masked]";
    }
}
