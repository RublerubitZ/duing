package com.duing.global.ai;

import com.fasterxml.jackson.annotation.JsonIgnoreProperties;
import com.fasterxml.jackson.annotation.JsonProperty;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.net.ConnectException;
import java.net.URI;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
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
 * <p>모델과 출력 상한은 0원 보장 계산의 근거라 설정으로 빼지 않는다(AiFeature 참고). 추론은 끈다 — 켜 두면 추론이
 * 출력 상한을 다 써 본문이 비고 30초를 넘긴다(2026-12-22 실측).
 *
 * <p>로깅 정책: 프롬프트·응답 본문·토큰·예외 메시지(요청 주소에 계정 ID 가 있다)를 싣지 않고 상태와 예외 종류만 남긴다.
 */
@Slf4j
public class WorkersAiTextClient implements AiTextClient {

    private static final String TEXT_MODEL = "@cf/google/gemma-4-26b-a4b-it";
    private static final String EMBEDDING_MODEL = "@cf/baai/bge-m3";
    // 한도 소진과 혼잡(3040)이 모두 429 로 온다 — 본문으로 가른다. 문서의 코드는 3036, 실제로 받은 코드는 4006 이다(2026-12-22).
    private static final Pattern DAILY_ALLOCATION_USED_UP =
            Pattern.compile("\"code\"\\s*:\\s*(?:3036|4006)\\b|daily free allocation");

    private final Function<Duration, RestClient> restClientWithTimeout;
    private final ObjectMapper objectMapper;
    private final String runUrl;
    private final String authorizationHeader;

    public WorkersAiTextClient(Function<Duration, RestClient> restClientWithTimeout, ObjectMapper objectMapper,
                               AiProperties aiProperties) {
        this.restClientWithTimeout = restClientWithTimeout;
        this.objectMapper = objectMapper;
        this.runUrl = "https://api.cloudflare.com/client/v4/accounts/" + aiProperties.accountId() + "/ai/run/";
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

    @JsonIgnoreProperties(ignoreUnknown = true)
    record EmbeddingResponse(EmbeddingResult result) {}

    @JsonIgnoreProperties(ignoreUnknown = true)
    record EmbeddingResult(List<float[]> data) {}

    @Override
    public boolean isEnabled() {
        return true;
    }

    @Override
    public String complete(AiFeature feature, String systemPrompt, String userPrompt, Duration timeout) {
        long startedAt = System.nanoTime();
        RunResponse runResponse = run(feature, TEXT_MODEL, Map.of(
                "messages", List.of(
                        Map.of("role", "system", "content", systemPrompt),
                        Map.of("role", "user", "content", userPrompt)),
                "max_completion_tokens", feature.getMaxOutputTokens(),
                "response_format", Map.of("type", "json_object"),
                "chat_template_kwargs", Map.of("enable_thinking", false)), timeout, RunResponse.class);
        RunResult runResult = runResponse == null ? null : runResponse.result();
        Usage usage = runResult == null ? null : runResult.usage();
        Choice choice = runResult == null || runResult.choices() == null || runResult.choices().isEmpty()
                ? null : runResult.choices().getFirst();
        String content = choice == null || choice.message() == null ? null : choice.message().content();
        if (!StringUtils.hasText(content)) {
            log.warn("[{}] 본문이 빈 응답 elapsedMs={} usage={}", feature.getLabel(), elapsedMillisSince(startedAt), usage);
            throw new AiCallException(AiCallException.Reason.FAILED);
        }
        log.info("[{}] 응답 elapsedMs={} usage={}", feature.getLabel(), elapsedMillisSince(startedAt), usage);
        return content;
    }

    @Override
    public List<float[]> embed(AiFeature feature, List<String> texts, Duration timeout) {
        long startedAt = System.nanoTime();
        EmbeddingResponse embeddingResponse =
                run(feature, EMBEDDING_MODEL, Map.of("text", texts), timeout, EmbeddingResponse.class);
        List<float[]> vectors = embeddingResponse == null || embeddingResponse.result() == null
                ? null : embeddingResponse.result().data();
        if (vectors == null || vectors.size() != texts.size()) {
            log.warn("[{}] 벡터 수가 다른 응답 elapsedMs={}", feature.getLabel(), elapsedMillisSince(startedAt));
            throw new AiCallException(AiCallException.Reason.FAILED);
        }
        log.info("[{}] 벡터 {}건 elapsedMs={}", feature.getLabel(), vectors.size(), elapsedMillisSince(startedAt));
        return vectors;
    }

    private <T> T run(AiFeature feature, String model, Map<String, Object> request, Duration timeout, Class<T> responseType) {
        String requestBody = toJson(request);
        long startedAt = System.nanoTime();
        try {
            // 문자열로 보낸다 — Content-Length 가 붙어 chunked 전송을 피한다(SlackNotifier 와 같은 이유).
            return restClientWithTimeout.apply(timeout).post()
                    .uri(URI.create(runUrl + model))
                    .header(HttpHeaders.AUTHORIZATION, authorizationHeader)
                    .contentType(MediaType.APPLICATION_JSON)
                    .body(requestBody)
                    .retrieve()
                    .body(responseType);
        } catch (RestClientResponseException httpFailure) {
            throw toCallException(feature, httpFailure, elapsedMillisSince(startedAt));
        } catch (RestClientException callFailure) {
            log.warn("[{}] 호출 실패({}) elapsedMs={}",
                    feature.getLabel(), callFailure.getClass().getSimpleName(), elapsedMillisSince(startedAt));
            throw new AiCallException(isConnectionNotMade(callFailure)
                    ? AiCallException.Reason.NOT_EXECUTED : AiCallException.Reason.FAILED);
        }
    }

    private String toJson(Map<String, Object> request) {
        try {
            return objectMapper.writeValueAsString(request);
        } catch (JsonProcessingException serializationFailure) {
            throw new IllegalStateException("AI 요청 본문을 만들 수 없습니다.", serializationFailure);
        }
    }

    private static AiCallException toCallException(AiFeature feature, RestClientResponseException httpFailure,
                                                   long elapsedMillis) {
        HttpStatusCode statusCode = httpFailure.getStatusCode();
        boolean isTooManyRequests = statusCode.isSameCodeAs(HttpStatus.TOO_MANY_REQUESTS);
        if (statusCode.is4xxClientError() && !isTooManyRequests
                && !statusCode.isSameCodeAs(HttpStatus.REQUEST_TIMEOUT)) {
            log.error("[{}] 호출 거절(HTTP {}) elapsedMs={} — 계정·토큰·모델 설정을 확인하세요.",
                    feature.getLabel(), statusCode.value(), elapsedMillis);
            return new AiCallException(AiCallException.Reason.FAILED);
        }
        log.warn("[{}] 호출 실패(HTTP {}) elapsedMs={}", feature.getLabel(), statusCode.value(), elapsedMillis);
        if (isTooManyRequests && DAILY_ALLOCATION_USED_UP.matcher(httpFailure.getResponseBodyAsString()).find()) {
            return new AiCallException(AiCallException.Reason.TOTAL_LIMIT);
        }
        return new AiCallException(isTooManyRequests
                ? AiCallException.Reason.NOT_EXECUTED : AiCallException.Reason.FAILED);
    }

    // 시간 초과(SocketTimeoutException)는 연결·읽기의 예외 종류가 같아 가를 수 없다 — 돌려주지 않는 쪽으로 둔다.
    private static boolean isConnectionNotMade(RestClientException callFailure) {
        Throwable cause = callFailure.getCause();
        return cause instanceof ConnectException || cause instanceof UnknownHostException;
    }

    private static long elapsedMillisSince(long startedAt) {
        return (System.nanoTime() - startedAt) / 1_000_000;
    }
}
