package com.duing.global.ai;

import java.time.Duration;
import java.util.List;

/** AI 가 꺼져 있을 때의 구현. */
public class DisabledAiTextClient implements AiTextClient {

    @Override
    public boolean isEnabled() {
        return false;
    }

    @Override
    public String complete(AiFeature feature, String systemPrompt, String userPrompt, Duration timeout) {
        throw new AiCallException(AiCallException.Reason.NOT_EXECUTED);
    }

    @Override
    public List<float[]> embed(AiFeature feature, List<String> texts, Duration timeout) {
        throw new AiCallException(AiCallException.Reason.NOT_EXECUTED);
    }
}
