package com.duing.domain.clubregistration.event;

/** 제출 트랜잭션 안에서 발행 — 접수 알림(BE-4)은 AFTER_COMMIT 으로 받아 롤백되면 나가지 않는다(스펙 §7-4). */
public record ClubRegistrationSubmittedEvent(Long registrationId, Long clubId, String clubName) {
}
