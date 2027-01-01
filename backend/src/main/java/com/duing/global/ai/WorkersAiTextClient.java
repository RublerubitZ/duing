package com.duing.global.ai;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.ConnectException;
import java.net.URI;
import java.net.UnknownHostException;
import java.util.List;
import java.util.Map;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.HttpStatusCode;
import org.springframework.http.MediaType;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;
import org.springframework.web.client.RestClientResponseException;

/**
 * Cloudflare Workers AI REST 어댑터.
 *
 * <p>모델과 출력 상한은 0원 보장 계산의 근거라 설정으로 빼지 않는다(AiDailyQuota 참고). 추론은 끈다 — 켜 두면 추론이
 * 출력 상한을 다 써 본문이 비고 30초를 넘긴다(2026-12-22 실측).
 *
 * <p>로깅 정책: 프롬프트·응답 본문·토큰·예외 메시지(요청 주소에 계정 ID 가 있다)를 싣지 않고 상태와 예외 종류만 남긴다.
 */
@Slf4j
public class WorkersAiTextClient implements AiTextClient {

    static final String MODEL = "@cf/google/gemma-4-26b-a4b-it";
    static final int MAX_OUTPUT_TOKENS = 2048;
    // 한도 소진(3036)과 혼잡(3040)이 모두 429 로 온다 — 본문으로 가른다.
    private static final Pattern DAILY_ALLOCATION_USED_UP =
            Pattern.compile("\"code\"\\s*:\\s*3036\\b|daily free allocation");

    private final RestClient workersAiRestClient;
    private final ObjectMapper objectMapper;
    private final URI runUri;
    private final String authorizationHeader;

    public WorkersAiTextClient(RestClient workersAiRestClient, ObjectMapper objectMapper, AiProperties aiProperties) {
        this.workersAiRestClient = workersAiRestClient;
        this.objectMapper = objectMapper;
        this.runUri = URI.create("https://api.cloudflare.com/client/v4/accounts/"
                + aiProperties.accountId() + "/ai/run/" + MODEL);
        this.authorizationHeader = "Bearer " + aiProperties.apiToken();
    }

    @JsonIgnoreProperties(ignoreUnknown = true)
    record RunResponse(RunResult result) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record RunResult(List<Choice> choices, Usage usage) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Choice(Message message) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Message(String content) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record Usage(@JsonProperty("prompt_tokens") int promptTokens,
                 @JsonProperty("completion_tokens") int completionTokens) {}

    @Override
    public boolean isEnabled() {
        return true;
    }

    @Override
    public String complete(String systemPrompt, String userPrompt) {
        String requestBody = toRequestBody(systemPrompt, userPrompt);
        long startedAt = System.nanoTime();
        RunResponse runResponse;
        try {
            // 문자열로 보낸다 — Content-Length 가 붙어 chunked 전송을 피한다(SlackNotifier 와 같은 이유).
            runResponse = workersAiRestClient.post()
                    .uri(runUri)
                    .header(HttpHeaders.AUTHORIZATION, authorizationHeader)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(RunResponse.class);
        } catch (RestClientResponseException httpFailure) {
            throw toDraftException(httpFailure, elapsedMillisSince(startedAt));
        } catch (RestClientException callFailure) {
            log.warn("[AI 초안] 호출 실패({}) elapsedMs={}",
                    callFailure.getClass().getSimpleName(), elapsedMillisSince(startedAt));
            throw new AiDraftException.FailedException(isConnectionNotMade(callFailure));
        }
        return contentOf(runResponse, elapsedMillisSince(startedAt));
    }

    private String toRequestBody(String systemPrompt, String userPrompt) {
        try {
            return objectMapper.writeValueAsString(Map.of(
                    "messages", List.of(
                            Map.of("role", "system", "content", systemPrompt),
                            Map.of("role", "user", "content", userPrompt)),
                    "max_completion_tokens", MAX_OUTPUT_TOKENS,
                    "response_format", Map.of("type", "json_object"),
                    "chat_template_kwargs", Map.of("enable_thinking", false)));
        } catch (JsonProcessingException serializationFailure) {
            throw new IllegalStateException("AI 요청 본문을 만들 수 없습니다.", serializationFailure);
        }
    }

    private static AiDraftException toDraftException(RestClientResponseException httpFailure, long elapsedMillis) {
        HttpStatusCode statusCode = httpFailure.getStatusCode();
        boolean isTooManyRequests = statusCode.isSameCodeAs(HttpStatus.TOO_MANY_REQUESTS);
        if (statusCode.is4xxClientError() && !isTooManyRequests
                && !statusCode.isSameCodeAs(HttpStatus.REQUEST_TIMEOUT)) {
            log.error("[AI 초안] 호출 거절(HTTP {}) elapsedMs={} — 계정·토큰·모델 설정을 확인하세요.",
                    statusCode.value(), elapsedMillis);
            return new AiDraftException.FailedException(false);
        }
        log.warn("[AI 초안] 호출 실패(HTTP {}) elapsedMs={}", statusCode.value(), elapsedMillis);
        if (isTooManyRequests && DAILY_ALLOCATION_USED_UP.matcher(httpFailure.getResponseBodyAsString()).find()) {
            return new AiDraftException.QuotaExhaustedException();
        }
        return new AiDraftException.FailedException(isTooManyRequests);
    }

    // 시간 초과(SocketTimeoutException)는 연결·읽기의 예외 종류가 같아 가를 수 없다 — 돌려주지 않는 쪽으로 둔다.
    private static boolean isConnectionNotMade(RestClientException callFailure) {
        Throwable cause = callFailure.getCause();
        return cause instanceof ConnectException || cause instanceof UnknownHostException;
    }

    private static String contentOf(RunResponse runResponse, long elapsedMillis) {
        RunResult runResult = runResponse == null ? null : runResponse.result();
        Usage usage = runResult == null ? null : runResult.usage();
        Choice choice = runResult == null || runResult.choices() == null || runResult.choices().isEmpty()
                ? null : runResult.choices().getFirst();
        String content = choice == null || choice.message() == null ? null : choice.message().content();
        if (!StringUtils.hasText(content)) {
            log.warn("[AI 초안] 본문이 빈 응답 elapsedMs={} usage={}", elapsedMillis, usage);
            throw new AiDraftException.FailedException(false);
        }
        log.info("[AI 초안] 응답 elapsedMs={} usage={}", elapsedMillis, usage);
        return content;
    }

    private static long elapsedMillisSince(long startedAt) {
        return (System.nanoTime() - startedAt) / 1_000_000;
    }
}
