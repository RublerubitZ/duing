package com.duing.domain.clubregistration.event;

/** 승인 대기를 떠난 결과 — 결과 알림 종류와 dedup 키(CLUB_REGISTRATION_<결과>)를 가른다. */
public enum ClubRegistrationResult {
    APPROVED,
    REJECTED
}
