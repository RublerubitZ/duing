package com.duing.domain.clubregistration.service.dto;

import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.fasterxml.jackson.annotation.JsonIgnoreProperties;

/** 명단 한 행(이름·학번·학과·전화번호 + 임원 표시, 임원이 아니면 null). */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ClubRegistrationMember(String name, String studentId, String department, String phone,
                                     ClubRegistrationOfficerRole officerRole) {
}
