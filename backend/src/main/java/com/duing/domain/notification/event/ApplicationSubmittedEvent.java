package com.duing.domain.notification.event;

import java.time.LocalDate;

/** {@code submittedOn} 은 제출일(KST) — 알림이 자정을 넘겨 처리돼도 제출한 날의 알림으로 남긴다. */
public record ApplicationSubmittedEvent(
        Long applicationId, Long recruitmentId, Long clubId, Long applicantUserId, String recruitmentTitle,
        LocalDate submittedOn) {
}
