package com.duing.domain.notification.service.dto.query;

/** 알림 묶음 저장 결과 — 새로 만든 건수와 저장하지 못한 건수. 이미 있어 건너뛴 건은 어느 쪽에도 세지 않는다. */
public record CreateNotificationsResult(int created, int failed) {
}
