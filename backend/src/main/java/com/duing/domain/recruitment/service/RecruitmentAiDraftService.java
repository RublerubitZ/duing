package com.duing.domain.recruitment.service;

import com.duing.domain.recruitment.service.dto.command.CreateRecruitmentAiDraftCommand;
import com.duing.domain.recruitment.service.dto.query.RecruitmentAiDraftQuery;

public interface RecruitmentAiDraftService {

    /** 안내문과 질문 초안을 만들어 돌려준다. 저장하지 않는다. */
    RecruitmentAiDraftQuery create(CreateRecruitmentAiDraftCommand createCommand);
}
