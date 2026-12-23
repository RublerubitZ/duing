package com.duing.domain.recruitment.service.dto.query;

import com.duing.domain.recruitment.entity.QuestionType;
import java.util.List;

/** AI 가 만든 모집 초안 — 저장하지 않는다. 운영진이 고른 뒤 기존 모집 생성으로만 저장된다. */
public record RecruitmentAiDraftQuery(
        String content,
        List<QuestionDraft> questionItems
) {
    public record QuestionDraft(
            String text,
            QuestionType type,
            boolean required,
            List<String> choiceLabels
    ) {
    }
}
