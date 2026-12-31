package com.duing.domain.clubregistration.service.dto;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import java.util.List;

/**
 * 암호문의 평문 JSON(스펙 §6-2) — 중앙은 명단+지도교수, 단과대는 빈 명단+지도교수.
 * 미래 버전이 키를 더해도 이 버전으로 롤백했을 때 풀 수 있게 모르는 키는 무시한다(선례 ClubFaq).
 */
@JsonIgnoreProperties(ignoreUnknown = true)
public record ClubRegistrationDetails(List<ClubRegistrationMember> members, ClubRegistrationAdvisor advisor) {
}
