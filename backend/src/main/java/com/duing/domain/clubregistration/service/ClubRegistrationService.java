package com.duing.domain.clubregistration.service;

import com.duing.domain.clubregistration.service.dto.command.SubmitClubRegistrationCommand;

public interface ClubRegistrationService {

    /** 동아리 등록 신청 제출 — 만든 승인 대기 동아리의 id 를 돌려준다. */
    Long submit(SubmitClubRegistrationCommand command);
}
