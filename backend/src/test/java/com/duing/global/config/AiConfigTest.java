package com.duing.global.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.global.ai.AiProperties;
import com.duing.global.ai.AiRecommendationProperties;
import com.duing.global.ai.AiTextClient;
import com.duing.global.ai.DisabledAiTextClient;
import com.duing.global.ai.StubAiTextClient;
import com.duing.global.ai.WorkersAiTextClient;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.io.IOException;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.time.Duration;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.boot.test.context.runner.ApplicationContextRunner;
import org.springframework.mock.env.MockEnvironment;
import org.springframework.web.client.ResourceAccessException;
import org.springframework.web.client.RestClient;

class AiConfigTest {

    // 테스트 전용 더미 값 — 실 시크릿 아님.
    private static final String ACCOUNT_ID = "0123456789abcdef0123456789abcdef";
    private static final String API_TOKEN = "dummy-workers-ai-token";
    private static final String OTHER_STORAGE = "https://ffffffffffffffffffffffffffffffff.r2.cloudflarestorage.com";

    @Test
    @DisplayName("workers-ai 이고 두 값이 모양에 맞으면 실제 호출 구현을 쓴다")
    void completeSettingsUseWorkersAi() {
        assertThat(clientOf(new AiProperties("workers-ai", ACCOUNT_ID, API_TOKEN), OTHER_STORAGE, "prod"))
                .isInstanceOf(WorkersAiTextClient.class);
    }

    @Test
    @DisplayName("계정 ID 나 토큰이 비면 기동은 되고 꺼진다")
    void missingValueTurnsOff() {
        assertTurnedOff(new AiProperties("workers-ai", "", API_TOKEN), OTHER_STORAGE);
        assertTurnedOff(new AiProperties("workers-ai", ACCOUNT_ID, null), OTHER_STORAGE);
    }

    @Test
    @DisplayName("계정 ID 와 토큰을 바꿔 넣거나 토큰에 공백이 섞이면 꺼진다")
    void malformedValueTurnsOff() {
        assertTurnedOff(new AiProperties("workers-ai", API_TOKEN, ACCOUNT_ID), OTHER_STORAGE);
        assertTurnedOff(new AiProperties("workers-ai", ACCOUNT_ID, API_TOKEN + "\n"), OTHER_STORAGE);
    }

    @Test
    @DisplayName("이미지 저장소와 같은 계정이면 꺼진다 — 결제수단이 있는 계정으로 과금되지 않게")
    void storageAccountTurnsOff() {
        assertTurnedOff(new AiProperties("workers-ai", ACCOUNT_ID, API_TOKEN),
                "https://" + ACCOUNT_ID + ".r2.cloudflarestorage.com");
    }

    @Test
    @DisplayName("설정 오류 문장에 계정 ID 와 토큰을 싣지 않는다")
    void problemDoesNotExposeValues() {
        Optional<String> problem = AiConfig.findProblem(new AiProperties("workers-ai", ACCOUNT_ID, API_TOKEN), false,
                "https://" + ACCOUNT_ID + ".r2.cloudflarestorage.com");

        assertThat(problem).isPresent();
        assertThat(problem.get()).doesNotContain(ACCOUNT_ID, API_TOKEN);
    }

    @Test
    @DisplayName("stub 은 로컬·테스트에서만 켜지고 운영이 섞이면 꺼진다")
    void stubIsForLocalAndTestOnly() {
        AiProperties stubSettings = new AiProperties("stub", null, null);

        assertThat(clientOf(stubSettings, "", "local")).isInstanceOf(StubAiTextClient.class);
        assertThat(clientOf(stubSettings, "", "prod")).isInstanceOf(DisabledAiTextClient.class);
        assertThat(clientOf(stubSettings, "", "prod", "local")).isInstanceOf(DisabledAiTextClient.class);
    }

    @Test
    @DisplayName("값이 없거나 disabled 면 설정 오류 없이 꺼져 있고, 모르는 값은 설정 오류다")
    void blankIsOffAndUnknownIsProblem() {
        assertThat(AiConfig.findProblem(new AiProperties(null, null, null), false, null)).isEmpty();
        assertThat(AiConfig.findProblem(new AiProperties("disabled", null, null), false, null)).isEmpty();
        assertThat(AiConfig.findProblem(new AiProperties("openai", null, null), false, null)).isPresent();
        assertThat(clientOf(new AiProperties("", null, null), null, "prod").isEnabled()).isFalse();
    }

    @Test
    @Timeout(10)
    @DisplayName("응답이 멈추면 준 시간 안에 끊는다")
    void stalledResponseIsCutWithinTimeout() throws IOException {
        try (ServerSocket silentServer = new ServerSocket(0, 1, InetAddress.getLoopbackAddress())) {
            RestClient restClient = AiConfig.restClientWithTimeout(Duration.ofSeconds(4));
            long startedAt = System.nanoTime();

            assertThatThrownBy(() -> restClient.get()
                    .uri("http://127.0.0.1:" + silentServer.getLocalPort()).retrieve().toBodilessEntity())
                    .isInstanceOf(ResourceAccessException.class);

            assertThat(Duration.ofNanos(System.nanoTime() - startedAt)).isLessThan(Duration.ofSeconds(4));
        }
    }

    @ParameterizedTest
    @CsvSource({"'', false", "false, false", "yes, false", "true, true"})
    @DisplayName("추천은 값이 true 일 때만 켜진다 — 빈 값으로 두어도 기동한다")
    void recommendationIsOffByDefault(String enabled, boolean expected) {
        new ApplicationContextRunner().withUserConfiguration(RecommendationPropertiesConfig.class)
                .withPropertyValues("ai.recommendation.enabled=" + enabled)
                .run(context -> assertThat(context.getBean(AiRecommendationProperties.class).isOn()).isEqualTo(expected));
    }

    @EnableConfigurationProperties(AiRecommendationProperties.class)
    static class RecommendationPropertiesConfig {
    }

    private static void assertTurnedOff(AiProperties aiProperties, String storageEndpoint) {
        assertThat(AiConfig.findProblem(aiProperties, false, storageEndpoint)).isPresent();
        assertThat(clientOf(aiProperties, storageEndpoint, "prod")).isInstanceOf(DisabledAiTextClient.class);
    }

    private static AiTextClient clientOf(AiProperties aiProperties, String storageEndpoint, String... profiles) {
        MockEnvironment environment = new MockEnvironment();
        environment.setActiveProfiles(profiles);
        return new AiConfig().aiTextClient(
                aiProperties, new AiRecommendationProperties("true"), environment, new ObjectMapper(), storageEndpoint);
    }
}
