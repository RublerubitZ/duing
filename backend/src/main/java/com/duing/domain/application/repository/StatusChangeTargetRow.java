package com.duing.domain.application.repository;

/** 일괄 불합격 대상 한 건 — 인가·잠금에 쓸 번호와 잠그기 전 version({@link ApplicationRepository#findStatusChangeTargets}). */
public interface StatusChangeTargetRow {

    Long getApplicationId();

    Long getVersion();

    Long getApplicantId();

    Long getClubId();
}
