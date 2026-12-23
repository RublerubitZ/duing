package com.duing.domain.club.recommendation.service;

import com.duing.global.ai.AiCallException;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.util.Collection;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Component;

/**
 * 모델이 고른 결과를 읽는다. 모델 출력은 신뢰하지 않는다 — 보낸 목록에 없는 번호와, 보낸 글에 그대로 있지 않은 인용은 버린다.
 * 빈 목록은 "맞는 곳 없음" 이라는 정상 결과다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
class ClubRecommendationParser {

    private static final int MAX_OPEN = 3;
    private static final int MAX_CLOSED = 5;
    private static final int MAX_QUOTE_LENGTH = 60;

    private final ObjectMapper objectMapper;

    record Pick(Long clubId, String quote) {}

    List<Pick> parse(String modelOutput, ClubCandidates candidates) {
        JsonNode result = readJson(modelOutput);
        Collection<Pick> openPicks = picksOf(result.path("open"), candidates.open(), 1, MAX_OPEN);
        Collection<Pick> closedPicks =
                picksOf(result.path("closed"), candidates.closed(), candidates.open().size() + 1, MAX_CLOSED);
        log.info("[AI 추천] 고른 곳 — 모집 중 {}, 모집 안 함 {}", openPicks.size(), closedPicks.size());
        return Stream.concat(openPicks.stream(), closedPicks.stream()).toList();
    }

    private JsonNode readJson(String modelOutput) {
        JsonNode result;
        try {
            result = objectMapper.readTree(modelOutput);
        } catch (JsonProcessingException malformedJson) {
            log.warn("[AI 추천] 결과를 쓸 수 없음 — JSON 해석 실패");
            throw new AiCallException(AiCallException.Reason.FAILED);
        }
        if (!result.path("open").isArray() && !result.path("closed").isArray()) {
            log.warn("[AI 추천] 결과를 쓸 수 없음 — 목록 없음");
            throw new AiCallException(AiCallException.Reason.FAILED);
        }
        return result;
    }

    private static Collection<Pick> picksOf(JsonNode pickNodes, List<ClubProfile> clubs, int firstNumber, int limit) {
        Map<Long, Pick> pickByClubId = new LinkedHashMap<>();
        for (JsonNode pickNode : pickNodes) {
            int index = pickNode.path("no").asInt() - firstNumber;
            if (index >= 0 && index < clubs.size() && pickByClubId.size() < limit) {
                ClubProfile club = clubs.get(index);
                pickByClubId.putIfAbsent(club.clubId(), new Pick(club.clubId(), quoteOf(pickNode, club)));
            }
        }
        return pickByClubId.values();
    }

    private static String quoteOf(JsonNode pickNode, ClubProfile club) {
        String quote = pickNode.path("quote").asText("").strip();
        if (quote.isEmpty() || !club.intro().contains(quote) || (club.heading() + ".").contains(quote)) {
            return null;
        }
        return quote.length() > MAX_QUOTE_LENGTH ? ClubProfile.cut(quote, MAX_QUOTE_LENGTH).stripTrailing() + "…" : quote;
    }
}
