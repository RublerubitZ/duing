package com.duing.global.ai;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowableOfType;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.header;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.jsonPath;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.method;
import static org.springframework.test.web.client.match.MockRestRequestMatchers.requestTo;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withException;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withStatus;
import static org.springframework.test.web.client.response.MockRestResponseCreators.withSuccess;

import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.ConnectException;
import java.net.SocketTimeoutException;
import java.net.UnknownHostException;
import java.time.Duration;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpMethod;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.test.web.client.MockRestServiceServer;
import org.springframework.test.web.client.ResponseCreator;
import org.springframework.web.client.RestClient;

@ExtendWith(OutputCaptureExtension.class)
class WorkersAiTextClientTest {

    // 테스트 전용 더미 값 — 실 시크릿 아님.
    private static final AiProperties AI_PROPERTIES =
            new AiProperties("workers-ai", "0123456789abcdef0123456789abcdef", "dummy-workers-ai-token");

    private static final Duration TIMEOUT = Duration.ofSeconds(10);

    private MockRestServiceServer workersAiServer;
    private WorkersAiTextClient workersAiTextClient;

    @BeforeEach
    void setUp() {
        RestClient.Builder restClientBuilder = RestClient.builder();
        workersAiServer = MockRestServiceServer.bindTo(restClientBuilder).build();
        workersAiTextClient = new WorkersAiTextClient(
                timeout -> restClientBuilder.build(), new ObjectMapper(), AI_PROPERTIES);
    }

    @Test
    @DisplayName("추론을 끄고 출력 상한을 건 요청을 보내 모델이 쓴 글을 돌려받는다")
    void sendsBoundedRequestAndReturnsContent() {
        workersAiServer.expect(requestTo("https://api.cloudflare.com/client/v4/accounts/"
                        + "0123456789abcdef0123456789abcdef/ai/run/@cf/google/gemma-4-26b-a4b-it"))
                .andExpect(method(HttpMethod.POST))
                .andExpect(header(HttpHeaders.AUTHORIZATION, "Bearer dummy-workers-ai-token"))
                .andExpect(jsonPath("$.chat_template_kwargs.enable_thinking").value(false))
                .andExpect(jsonPath("$.max_completion_tokens").value(2048))
                .andExpect(jsonPath("$.response_format.type").value("json_object"))
                .andExpect(jsonPath("$.messages[0].role").value("system"))
                .andExpect(jsonPath("$.messages[0].content").value("한글 지시문"))
                .andExpect(jsonPath("$.messages[1].role").value("user"))
                .andExpect(jsonPath("$.messages[1].content").value("한글 동아리 정보"))
                // 2026-12-22 실제 응답에서 옮긴 모양.
                .andRespond(withSuccess("""
                        {"result":{"id":"9fe3","object":"chat.completion","choices":[{"index":0,
                          "message":{"role":"assistant","content":"{\\"content\\":\\"안내\\"}"},"finish_reason":"stop"}],
                          "usage":{"prompt_tokens":20,"completion_tokens":6,"total_tokens":26,"neurons":0.34}},
                         "success":true,"errors":[],"messages":[]}""", MediaType.APPLICATION_JSON));

        assertThat(workersAiTextClient.complete(AiFeature.RECRUITMENT_DRAFT, "한글 지시문", "한글 동아리 정보", TIMEOUT))
                .isEqualTo("{\"content\":\"안내\"}");
        workersAiServer.verify();
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"result\":{\"choices\":[{\"message\":{\"content\":null}}]}}",
            "{\"result\":{\"choices\":[]}}",
            "{\"result\":null}",
            "{}",
            "<html>",
    })
    @DisplayName("본문이 비었거나 모양이 다르면 실패이고, 모델이 돌았을 수 있어 횟수를 돌려주지 않는다")
    void unreadableResponseIsFailure(String responseBody) {
        assertFailed(withSuccess(responseBody, MediaType.APPLICATION_JSON), false);
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"success\":false,\"errors\":[{\"code\": 3036,\"message\":\"Account limited\"}]}",
            "{\"success\":false,\"errors\":[{\"code\":4006,\"message\":\"Account limited\"}]}",
            "{\"errors\":[{\"message\":\"you have used up your daily free allocation of 10,000 neurons\"}]}",
    })
    @DisplayName("429 가 무료 할당 소진이면 소진으로 알리고 횟수를 돌려준다")
    void dailyAllocationUsedUp(String responseBody) {
        AiCallException callFailure = failureOf(withStatus(HttpStatus.TOO_MANY_REQUESTS).body(responseBody));

        assertThat(callFailure.getReason()).isEqualTo(AiCallException.Reason.TOTAL_LIMIT);
        assertThat(callFailure.isRefundable()).isTrue();
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"errors\":[{\"code\":3040,\"message\":\"Capacity temporarily exceeded\"}]}", "", "busy"})
    @DisplayName("혼잡하거나 이유를 읽지 못한 429 는 일반 실패이고 횟수를 돌려준다")
    void busyIsRefundableFailure(String responseBody) {
        assertFailed(withStatus(HttpStatus.TOO_MANY_REQUESTS).body(responseBody), true);
    }

    @ParameterizedTest
    @ValueSource(ints = {400, 401, 403, 408, 500, 502, 504})
    @DisplayName("그 밖의 오류 응답은 실패이고 횟수를 돌려주지 않는다")
    void otherStatusIsNotRefundable(int status) {
        assertFailed(withStatus(HttpStatus.valueOf(status)).body("{}"), false);
    }

    @Test
    @DisplayName("연결이 맺어지지 않았으면 횟수를 돌려주고, 시간 초과면 돌려주지 않는다")
    void onlyUnmadeConnectionIsRefundable() {
        assertFailed(withException(new ConnectException("Connection refused")), true);
        assertFailed(withException(new UnknownHostException("api.cloudflare.com")), true);
        assertFailed(withException(new SocketTimeoutException("Read timed out")), false);
        assertFailed(withException(new IOException("Unexpected end of stream")), false);
    }

    @Test
    @DisplayName("설정 문제인 4xx 는 ERROR 로 남기고, 계정 ID·토큰·프롬프트·응답 본문은 로그에 싣지 않는다")
    void logsStatusOnly(CapturedOutput output) {
        assertFailed(withStatus(HttpStatus.UNAUTHORIZED).body("응답 본문"), false);
        assertFailed(withException(new ConnectException("https://api.cloudflare.com/0123456789abcdef")), true);

        assertThat(output).contains("ERROR", "HTTP 401", "ResourceAccessException")
                .doesNotContain("0123456789abcdef", "dummy-workers-ai-token", "비밀 지시문", "비밀 메모", "응답 본문");
    }

    @Test
    @DisplayName("추천은 출력 상한이 400토큰이다")
    void recommendationHasSmallerOutputLimit() {
        workersAiServer.expect(jsonPath("$.max_completion_tokens").value(400))
                .andRespond(withSuccess("{\"result\":{\"choices\":[{\"message\":{\"content\":\"{}\"}}]}}", MediaType.APPLICATION_JSON));

        assertThat(workersAiTextClient.complete(AiFeature.CLUB_RECOMMENDATION, "지시문", "문장", TIMEOUT)).isEqualTo("{}");
    }

    @Test
    @DisplayName("글을 순서대로 보내 같은 순서의 벡터를 받고, 로그에는 글을 싣지 않는다")
    void embedsTextsInOrder(CapturedOutput output) {
        workersAiServer.expect(requestTo("https://api.cloudflare.com/client/v4/accounts/"
                        + "0123456789abcdef0123456789abcdef/ai/run/@cf/baai/bge-m3"))
                .andExpect(jsonPath("$.text[0]").value("별 보러 가요"))
                .andExpect(jsonPath("$.text[1]").value("축구해요"))
                .andRespond(withSuccess("""
                        {"result":{"shape":[2,2],"data":[[0.5,-1.25],[0,1]],"pooling":"cls"},"success":true}""",
                        MediaType.APPLICATION_JSON));

        List<float[]> vectors = workersAiTextClient.embed(
                AiFeature.CLUB_RECOMMENDATION, List.of("별 보러 가요", "축구해요"), TIMEOUT);

        assertThat(vectors).containsExactly(new float[] {0.5f, -1.25f}, new float[] {0f, 1f});
        assertThat(output).contains("[AI 추천] 벡터 2건").doesNotContain("별 보러 가요");
    }

    @ParameterizedTest
    @ValueSource(strings = {"{\"result\":{\"data\":[[1,0]]}}", "{\"result\":null}", "{}"})
    @DisplayName("벡터 수가 보낸 글 수와 다르면 실패다 — 다른 동아리의 벡터로 견주지 않게")
    void vectorCountMustMatch(String responseBody) {
        workersAiServer.expect(method(HttpMethod.POST)).andRespond(withSuccess(responseBody, MediaType.APPLICATION_JSON));

        AiCallException callFailure = catchThrowableOfType(AiCallException.class, () -> workersAiTextClient.embed(
                AiFeature.CLUB_RECOMMENDATION, List.of("별 보러 가요", "축구해요"), TIMEOUT));

        assertThat(callFailure.getReason()).isEqualTo(AiCallException.Reason.FAILED);
    }

    private void assertFailed(ResponseCreator response, boolean refundable) {
        AiCallException callFailure = failureOf(response);
        assertThat(callFailure.getReason())
                .isEqualTo(refundable ? AiCallException.Reason.NOT_EXECUTED : AiCallException.Reason.FAILED);
        assertThat(callFailure.isRefundable()).isEqualTo(refundable);
    }

    private AiCallException failureOf(ResponseCreator response) {
        setUp();
        workersAiServer.expect(method(HttpMethod.POST)).andRespond(response);
        return catchThrowableOfType(AiCallException.class,
                () -> workersAiTextClient.complete(AiFeature.RECRUITMENT_DRAFT, "비밀 지시문", "비밀 메모", TIMEOUT));
    }
}
