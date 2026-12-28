package com.duing.global.monitoring.event;

/** 학생총회 재학생 인증 신청(커밋 후 Slack 운영 알림용). 이름·학번은 싣지 않는다 — 관리자 화면에서 본다. */
public record AssemblyVerificationRequestedEvent(Long verificationId, long pendingCount) {
}
