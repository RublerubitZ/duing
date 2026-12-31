package com.duing.domain.interview.repository;

import java.time.LocalDateTime;

/** {@link InterviewRoundMemberRepository#findUnansweredWithDeadlineBetween} 의 interface projection. */
public interface UnansweredRoundMemberRow {

    Long getRoundId();

    Long getApplicationId();

    LocalDateTime getAvailabilityDeadline();
}
