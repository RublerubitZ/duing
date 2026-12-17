package com.duing.domain.clubregistration.service.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

@JsonIgnoreProperties(ignoreUnknown = true)
public record ClubRegistrationAdvisor(String name, String department) {

    /** 개인정보라 값을 싣지 않는다 — 검증 실패 메시지·로그에 평문이 새지 않게. */
    @Override
    public String toString() {
        return "ClubRegistrationAdvisor[masked]";
    }
}
