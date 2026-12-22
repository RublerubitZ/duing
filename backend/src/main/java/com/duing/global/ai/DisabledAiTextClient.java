package com.duing.global.ai;

/** AI 초안이 꺼져 있을 때의 구현. */
public class DisabledAiTextClient implements AiTextClient {

    @Override
    public boolean isEnabled() {
        return false;
    }

    @Override
    public String complete(String systemPrompt, String userPrompt) {
        throw new AiDraftException.DisabledException();
    }
}
