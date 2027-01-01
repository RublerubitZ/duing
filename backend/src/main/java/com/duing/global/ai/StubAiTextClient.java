package com.duing.global.ai;

/** 로컬·테스트용 — 외부를 부르지 않고 늘 같은 초안을 돌려준다. */
public class StubAiTextClient implements AiTextClient {

    static final String DRAFT_JSON = """
            {"content": "**함께할 분을 기다려요!**\\n\\n스텁이 만든 안내문이에요. 실제 AI 를 부르지 않았어요.",
             "questionItems": [
               {"text": "지원 동기를 알려 주세요.", "type": "TEXT", "required": true, "choices": []},
               {"text": "활동 가능한 시간대를 골라 주세요.", "type": "MULTIPLE_CHOICE", "required": true,
                "choices": [{"label": "평일 저녁"}, {"label": "주말 낮"}]}
             ]}""";

    @Override
    public boolean isEnabled() {
        return true;
    }

    @Override
    public String complete(String systemPrompt, String userPrompt) {
        return DRAFT_JSON;
    }
}
