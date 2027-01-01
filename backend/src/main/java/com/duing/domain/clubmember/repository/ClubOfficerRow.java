package com.duing.domain.clubmember.repository;

/** 동아리별 운영진 알림 수신자 한 명. {@link ClubMemberRepository#findOfficersByClubIdIn} 의 JPQL 생성자 프로젝션 결과. */
public record ClubOfficerRow(Long clubId, Long userId) {}
