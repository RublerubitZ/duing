package com.duing.global.config;

import com.duing.global.ai.AiProperties;
import com.duing.global.ai.AiRecommendationProperties;
import com.duing.global.ai.AiTextClient;
import com.duing.global.ai.DisabledAiTextClient;
import com.duing.global.ai.StubAiTextClient;
import com.duing.global.ai.WorkersAiTextClient;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.util.Optional;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.properties.EnableConfigurationProperties;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.core.env.Environment;
import org.springframework.core.env.Profiles;
import org.springframework.http.client.SimpleClientHttpRequestFactory;
import org.springframework.util.StringUtils;
import org.springframework.web.client.RestClient;

/**
 * AI 구현 선택(모집 초안·동아리 추천이 함께 쓴다) — {@code ai.provider}: workers-ai(실제 호출) · stub(로컬·테스트) · 그 밖(꺼짐).
 *
 * <p>카카오 로그인과 같이 <b>설정이 틀려도 기동을 막지 않는다.</b> ERROR 로그를 남기고 꺼진 채로 뜬다.
 * 배포 뒤 기동 로그에서 "[AI] 설정 오류" 를 확인한다.
 */
@Slf4j
@Configuration
@EnableConfigurationProperties({AiProperties.class, AiRecommendationProperties.class})
public class AiConfig {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(3);
    private static final Duration MIN_READ_TIMEOUT = Duration.ofSeconds(1);
    private static final String PROVIDER_WORKERS_AI = "workers-ai";
    private static final String PROVIDER_STUB = "stub";
    private static final String PROVIDER_DISABLED = "disabled";
    // 두 값을 바꿔 넣으면 토큰이 요청 주소에 실린다 — 모양으로 거른다.
    private static final Pattern ACCOUNT_ID = Pattern.compile("[0-9a-f]{32}");
    private static final Pattern API_TOKEN = Pattern.compile("[\\x21-\\x7e]+");

    @Bean
    public AiTextClient aiTextClient(
            AiProperties aiProperties,
            AiRecommendationProperties aiRecommendationProperties,
            Environment environment,
            ObjectMapper objectMapper,
            @Value("${s3.endpoint:}") String storageEndpoint) {
        boolean stubAllowed = environment.acceptsProfiles(Profiles.of("(local | test) & !prod"));
        Optional<String> problem = findProblem(aiProperties, stubAllowed, storageEndpoint);
        if (problem.isPresent()) {
            log.error("[AI] 설정 오류 — {} AI 기능을 끈 채로 기동합니다.", problem.get());
            return new DisabledAiTextClient();
        }
        String provider = normalize(aiProperties.provider());
        if (PROVIDER_WORKERS_AI.equals(provider)) {
            log.info("[AI] 활성. 동아리 추천 {}.", aiRecommendationProperties.isOn() ? "켜짐" : "꺼짐");
            return new WorkersAiTextClient(AiConfig::restClientWithTimeout, objectMapper, aiProperties);
        }
        if (PROVIDER_STUB.equals(provider)) {
            log.warn("[AI] 스텁 — AI 를 부르지 않습니다. 로컬·테스트 전용.");
            return new StubAiTextClient(objectMapper);
        }
        log.info("[AI] 꺼짐.");
        return new DisabledAiTextClient();
    }

    /** 설정 오류를 찾는다. 문제가 없으면(꺼진 상태 포함) 비어 있다. 반환 문장에 설정값을 싣지 않는다. */
    static Optional<String> findProblem(AiProperties aiProperties, boolean stubAllowed, String storageEndpoint) {
        String provider = normalize(aiProperties.provider());
        if (provider.isEmpty() || PROVIDER_DISABLED.equals(provider)) {
            return Optional.empty();
        }
        if (PROVIDER_STUB.equals(provider)) {
            return stubAllowed
                    ? Optional.empty()
                    : Optional.of("ai.provider=stub 은 local·test 프로파일에서만 쓸 수 있습니다.");
        }
        if (!PROVIDER_WORKERS_AI.equals(provider)) {
            return Optional.of("ai.provider 는 workers-ai·stub·disabled 중 하나여야 합니다.");
        }
        if (!StringUtils.hasText(aiProperties.accountId()) || !StringUtils.hasText(aiProperties.apiToken())) {
            return Optional.of("WORKERS_AI_ACCOUNT_ID·WORKERS_AI_API_TOKEN 중 빈 값이 있습니다.");
        }
        if (!ACCOUNT_ID.matcher(aiProperties.accountId()).matches()
                || !API_TOKEN.matcher(aiProperties.apiToken()).matches()) {
            return Optional.of("WORKERS_AI_ACCOUNT_ID 는 32자리 16진수, WORKERS_AI_API_TOKEN 은 공백 없는 값이어야 합니다.");
        }
        // R2 주소에는 계정 ID 가 들어간다. R2 계정은 결제수단이 있을 수 있어 무료 한도를 넘으면 과금된다.
        if (storageEndpoint != null && storageEndpoint.contains(aiProperties.accountId())) {
            return Optional.of("WORKERS_AI_ACCOUNT_ID 가 이미지 저장소(S3_ENDPOINT) 계정과 같습니다. "
                    + "결제수단이 없는 전용 계정을 쓰세요.");
        }
        return Optional.empty();
    }

    private static String normalize(String provider) {
        return provider == null ? "" : provider.trim();
    }

    /** 남은 시간이 호출마다 달라 부를 때마다 만든다. 연결 제한을 뺀 나머지를 응답을 기다리는 데 쓴다. */
    static RestClient restClientWithTimeout(Duration timeout) {
        Duration readTimeout = timeout.minus(CONNECT_TIMEOUT);
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(CONNECT_TIMEOUT);
        requestFactory.setReadTimeout(
                readTimeout.compareTo(MIN_READ_TIMEOUT) < 0 ? MIN_READ_TIMEOUT : readTimeout);
        return RestClient.builder().requestFactory(requestFactory).build();
    }
}
