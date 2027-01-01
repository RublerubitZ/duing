package com.duing.domain.application.repository;

/** {@link ApplicationRepository#findInterviewNotificationTargets} 의 interface projection. */
public interface InterviewNotificationTargetRow {

    Long getApplicationId();

    Long getUserId();

    String getClubName();
}
