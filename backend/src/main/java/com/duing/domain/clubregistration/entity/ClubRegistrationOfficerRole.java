package com.duing.domain.clubregistration.entity;

/**
 * 중앙동아리 명단의 임원 표시(스펙 §5). 암호문 JSON 에 이름 문자열로 들어간다 —
 * 값을 바꾸거나 지우면 저장된 명단을 풀 때 알 수 없는 값이 되어 '불러오지 못함'으로 보인다.
 */
public enum ClubRegistrationOfficerRole {
    LEADER,
    VICE_LEADER,
    TREASURER
}
