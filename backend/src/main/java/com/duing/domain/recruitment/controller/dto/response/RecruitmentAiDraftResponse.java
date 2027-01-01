package com.duing.domain.recruitment.controller.dto.response;

import com.duing.domain.recruitment.entity.QuestionType;
import com.duing.domain.recruitment.service.dto.query.RecruitmentAiDraftQuery;
import java.util.List;

/** 질문 모양은 모집 생성 요청(QuestionItemPayload)과 같다 — 화면이 받은 값을 그대로 폼에 넣는다. */
public record RecruitmentAiDraftResponse(
        String content,
        List<QuestionItem> questionItems
) {
    public record QuestionItem(String text, QuestionType type, boolean required, List<ChoiceItem> choices) {
    }

    public record ChoiceItem(String label) {
    }

    public static RecruitmentAiDraftResponse from(RecruitmentAiDraftQuery draftQuery) {
        return new RecruitmentAiDraftResponse(
                draftQuery.content(),
                draftQuery.questionItems().stream()
                        .map(question -> new QuestionItem(question.text(), question.type(), question.required(),
                                question.choiceLabels().stream().map(ChoiceItem::new).toList()))
                        .toList());
    }
}
