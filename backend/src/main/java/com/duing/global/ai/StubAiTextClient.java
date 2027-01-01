package com.duing.global.ai;

import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import lombok.RequiredArgsConstructor;

/** 로컬·테스트용 — 외부를 부르지 않는다. 초안은 늘 같은 글, 추천은 받은 목록의 앞쪽 동아리와 소개글 끝부분이다. */
@RequiredArgsConstructor
public class StubAiTextClient implements AiTextClient {

    static final String DRAFT_JSON = """
            {"content": "**함께할 분을 기다려요!**\\n\\n스텁이 만든 안내문이에요. 실제 AI 를 부르지 않았어요.",
             "questionItems": [
               {"text": "지원 동기를 알려 주세요.", "type": "TEXT", "required": true, "choices": []},
               {"text": "활동 가능한 시간대를 골라 주세요.", "type": "MULTIPLE_CHOICE", "required": true,
                "choices": [{"label": "평일 저녁"}, {"label": "주말 낮"}]}
             ]}""";
    private static final int QUOTE_LENGTH = 40;
    private static final int VECTOR_SIZE = 64;

    private final ObjectMapper objectMapper;

    @Override
    public boolean isEnabled() {
        return true;
    }

    @Override
    public String complete(AiFeature feature, String systemPrompt, String userPrompt, Duration timeout) {
        return switch (feature) {
            case RECRUITMENT_DRAFT -> DRAFT_JSON;
            case CLUB_RECOMMENDATION -> pickFirstClubs(userPrompt);
        };
    }

    /** 같은 글자를 많이 쓴 글끼리 가깝다. */
    @Override
    public List<float[]> embed(AiFeature feature, List<String> texts, Duration timeout) {
        return texts.stream().map(text -> {
            float[] vector = new float[VECTOR_SIZE];
            text.chars().forEach(character -> vector[character % VECTOR_SIZE]++);
            return vector;
        }).toList();
    }

    private String pickFirstClubs(String userPrompt) {
        try {
            JsonNode request = objectMapper.readTree(userPrompt);
            return objectMapper.writeValueAsString(Map.of(
                    "open", firstClubs(request.path("open"), 3), "closed", firstClubs(request.path("closed"), 2)));
        } catch (JsonProcessingException malformedPrompt) {
            throw new IllegalStateException("추천 요청이 JSON 이 아닙니다.", malformedPrompt);
        }
    }

    private static List<Map<String, Object>> firstClubs(JsonNode clubs, int count) {
        List<Map<String, Object>> picks = new ArrayList<>();
        for (int index = 0; index < Math.min(count, clubs.size()); index++) {
            String intro = clubs.get(index).path("intro").asText();
            picks.add(Map.of("no", clubs.get(index).path("no").asInt(),
                    "quote", intro.substring(Math.max(0, intro.length() - QUOTE_LENGTH))));
        }
        return picks;
    }
}
