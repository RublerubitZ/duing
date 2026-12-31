package com.duing.global.config;

import com.duing.global.kakao.DisabledKakaoOAuthClient;
import com.duing.global.kakao.KakaoLinkTicketProvider;
import com.duing.global.kakao.KakaoOAuthClient;
import com.duing.global.kakao.KakaoProperties;
import com.duing.global.kakao.KakaoRestOAuthClient;
import com.duing.global.kakao.StubKakaoOAuthClient;
import java.nio.charset.StandardCharsets;
import java.security.SecureRandom;
import java.time.Duration;
import java.util.Optional;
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
 * 카카오 로그인 구현 선택 — {@code kakao.provider}: kakao(실제 호출) · stub(로컬·테스트) · 그 밖(꺼짐).
 *
 * <p><b>설정이 틀려도 기동을 막지 않는다.</b> 카카오 로그인은 선택 기능이라, 값이 비거나 잘못되면 ERROR 로그를 남기고
 * 꺼진 채로 뜬다(학번 로그인은 그대로 된다). 배포 뒤 기동 로그에서 "[카카오 로그인] 설정 오류" 를 확인한다.
 */
@Slf4j
@Configuration
@EnableConfigurationProperties(KakaoProperties.class)
public class KakaoLoginConfig {

    private static final Duration CONNECT_TIMEOUT = Duration.ofSeconds(3);
    private static final Duration READ_TIMEOUT = Duration.ofSeconds(3);
    private static final int MIN_TICKET_SECRET_BYTES = 32;
    private static final String PROVIDER_KAKAO = "kakao";
    private static final String PROVIDER_STUB = "stub";
    private static final String PROVIDER_DISABLED = "disabled";

    @Bean
    public KakaoOAuthClient kakaoOAuthClient(
            KakaoProperties kakaoProperties,
            Environment environment,
            @Value("${jwt.secret}") String jwtSecret,
            @Value("${web-auth.hint-secret}") String hintSecret) {
        // prod 가 함께 켜져 있으면(예: prod,local) 운영으로 본다 — 스텁은 회원번호만으로 누구로든 통과시킨다.
        boolean stubAllowed = environment.acceptsProfiles(Profiles.of("(local | test) & !prod"));
        Optional<String> problem = findProblem(kakaoProperties, stubAllowed, jwtSecret, hintSecret);
        if (problem.isPresent()) {
            log.error("[카카오 로그인] 설정 오류 — {} 카카오 로그인을 끈 채로 기동합니다.", problem.get());
            return new DisabledKakaoOAuthClient();
        }
        String provider = normalize(kakaoProperties.provider());
        if (PROVIDER_KAKAO.equals(provider)) {
            log.info("[카카오 로그인] 활성.");
            return new KakaoRestOAuthClient(kakaoRestClient(), kakaoProperties);
        }
        if (PROVIDER_STUB.equals(provider)) {
            log.warn("[카카오 로그인] 스텁 — 카카오를 부르지 않습니다. 로컬·테스트 전용.");
            return new StubKakaoOAuthClient();
        }
        log.info("[카카오 로그인] 꺼짐.");
        return new DisabledKakaoOAuthClient();
    }

    @Bean
    public KakaoLinkTicketProvider kakaoLinkTicketProvider(
            KakaoProperties kakaoProperties,
            @Value("${jwt.secret}") String jwtSecret,
            @Value("${web-auth.hint-secret}") String hintSecret) {
        if (isUsableTicketSecret(kakaoProperties.linkTicketSecret(), jwtSecret, hintSecret)) {
            return new KakaoLinkTicketProvider(kakaoProperties.linkTicketSecret().getBytes(StandardCharsets.UTF_8));
        }
        // 쓸 수 있는 키가 없으면(꺼짐, 키 없는 로컬 스텁) 기동마다 새 키를 만든다 — 다른 키와 겹칠 수 없고,
        // 재기동하면 진행 중이던 증표만 무효가 된다.
        byte[] ephemeralSecret = new byte[MIN_TICKET_SECRET_BYTES];
        new SecureRandom().nextBytes(ephemeralSecret);
        return new KakaoLinkTicketProvider(ephemeralSecret);
    }

    /** 설정 오류를 찾는다. 문제가 없으면(꺼진 상태 포함) 비어 있다. 반환 문장에 설정값을 싣지 않는다. */
    static Optional<String> findProblem(KakaoProperties kakaoProperties, boolean stubAllowed,
                                        String jwtSecret, String hintSecret) {
        String provider = normalize(kakaoProperties.provider());
        if (provider.isEmpty() || PROVIDER_DISABLED.equals(provider)) {
            return Optional.empty();
        }
        if (PROVIDER_STUB.equals(provider)) {
            return stubAllowed
                    ? Optional.empty()
                    : Optional.of("kakao.provider=stub 은 local·test 프로파일에서만 쓸 수 있습니다.");
        }
        if (!PROVIDER_KAKAO.equals(provider)) {
            return Optional.of("kakao.provider 는 kakao·stub·disabled 중 하나여야 합니다.");
        }
        if (!StringUtils.hasText(kakaoProperties.restApiKey())
                || !StringUtils.hasText(kakaoProperties.clientSecret())
                || !StringUtils.hasText(kakaoProperties.redirectUri())
                || !StringUtils.hasText(kakaoProperties.linkTicketSecret())) {
            return Optional.of("KAKAO_REST_API_KEY·KAKAO_CLIENT_SECRET·KAKAO_REDIRECT_URI·"
                    + "KAKAO_LINK_TICKET_SECRET 중 빈 값이 있습니다.");
        }
        if (!isUsableTicketSecret(kakaoProperties.linkTicketSecret(), jwtSecret, hintSecret)) {
            return Optional.of("KAKAO_LINK_TICKET_SECRET 은 32바이트 이상이고 JWT_SECRET·AUTH_HINT_SECRET 과 달라야 합니다.");
        }
        return Optional.empty();
    }

    /**
     * 증표 서명에 써도 되는 키인가. 로그인 토큰 검증은 서명만 보므로, 같은 키를 쓰면 증표가 로그인 토큰으로 읽힌다.
     */
    static boolean isUsableTicketSecret(String linkTicketSecret, String jwtSecret, String hintSecret) {
        return StringUtils.hasText(linkTicketSecret)
                && linkTicketSecret.getBytes(StandardCharsets.UTF_8).length >= MIN_TICKET_SECRET_BYTES
                && !linkTicketSecret.equals(jwtSecret)
                && !linkTicketSecret.equals(hintSecret);
    }

    private static String normalize(String provider) {
        return provider == null ? "" : provider.trim();
    }

    // 카카오 장애 때 요청 스레드가 길게 묶이지 않도록 짧은 타임아웃을 건다(MO 클라이언트와 같은 수준).
    private static RestClient kakaoRestClient() {
        SimpleClientHttpRequestFactory requestFactory = new SimpleClientHttpRequestFactory();
        requestFactory.setConnectTimeout(CONNECT_TIMEOUT);
        requestFactory.setReadTimeout(READ_TIMEOUT);
        return RestClient.builder().requestFactory(requestFactory).build();
    }
}
