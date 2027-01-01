package com.duing.domain.application.repository;

import java.util.Collection;

/** {@link ApplicationRepository#findStatusChangeTargets(Collection)} 의 행 — version 은 잠그기 전에 읽은 값이다. */
public interface StatusChangeTargetRow {

    Long getApplicationId();

    Long getVersion();

    Long getApplicantId();

    Long getClubId();
}
