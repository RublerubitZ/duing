package com.duing.domain.user.controller;

import static io.restassured.RestAssured.given;
import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.user.exception.PhoneVerificationException;
import com.duing.domain.user.service.MoPollThrottle;
import com.duing.domain.user.service.PhoneVerificationRateLimiter;
import com.duing.global.mo.StubMoVerificationClient;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.path.json.JsonPath;
import io.restassured.response.Response;
import java.time.Clock;
import java.time.LocalDateTime;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpStatus;

/**
 * Octomo 일일 쿼터의 클라이언트 IP 별 몫이 HTTP 경로(상태조회·QR 발급)에서 요청자 IP 로 걸리는지 고정한다.
 *
 * <p>요청마다 IP 를 바꿔야 해서 {@code X-Forwarded-For} 를 반영하는 설정({@code forward-headers-strategy=native})이
 * 필요하다 — 그 설정이 없는 {@link AuthPhoneVerificationTest} 와 나누고, 같은 설정의 {@code ForwardedClientIpTest} 와
 * 어노테이션을 똑같이 둬 컨텍스트를 함께 쓴다. XFF 값은 {@code ForwardedClientIpTest} 와 같은 문서용 공인 대역을 쓴다 —
 * 값이 여러 개면 사설 대역은 톰캣 밸브가 신뢰 프록시로 보고 건너뛴다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(
        webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT,
        properties = "server.forward-headers-strategy=native")
class MoDailyQuotaIpShareTest extends IntegrationTestBase {

    private static final String SHARE_SPENT_CLIENT_IP = "203.0.113.21";
    private static final String OTHER_CLIENT_IP = "198.51.100.33";
    private static final String SHARE_SPENT_PHONE = "010-2345-0001";
    private static final String OTHER_PHONE = "010-2345-0002";

    @LocalServerPort
    private int port;

    @Autowired
    private StubMoVerificationClient stubMoClient;

    @Autowired
    private PhoneVerificationRateLimiter rateLimiter;

    @Autowired
    private MoPollThrottle moPollThrottle;

    @Autowired
    private Clock clock;

    private record IssuedSession(String token, String code) {}

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        // @SpringBootTest 컨텍스트 공유로 in-memory 상태가 누적되므로 테스트마다 초기화한다.
        rateLimiter.reset();
        moPollThrottle.reset();
        stubMoClient.clear();
    }

    private IssuedSession issue(String phone, String clientIp) {
        JsonPath issueBody = given().contentType(ContentType.JSON)
                .header("X-Forwarded-For", clientIp)
                .body(Map.of("phone", phone))
                .when().post("/api/v1/auth/phone-verifications")
                .then().statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath();
        return new IssuedSession(
                issueBody.getString("data.verificationToken"), issueBody.getString("data.code"));
    }

    /** 수신 시뮬레이션 — 서비스가 하이픈을 제거해 조회하므로 스텁에도 숫자만으로 등록한다. */
    private void registerInbound(String phone, String code) {
        stubMoClient.registerInboundMessage(phone.replace("-", ""), code);
    }

    /** 상태 조회는 토큰이 URL 에 남지 않도록 POST body 로 보낸다(#626). */
    private Response requestStatus(String token, String clientIp) {
        return given().contentType(ContentType.JSON)
                .header("X-Forwarded-For", clientIp)
                .body(Map.of("verificationToken", token))
                .when().post("/api/v1/auth/phone-verifications/status");
    }

    /**
     * 그 IP 의 하루 몫을 다 쓴다. 몫 값은 다른 패키지의 package-private 상수라 거절이 날 때까지 예약한다 —
     * 몫이 없으면 전역 상한에서 부모 예외가 나 이 헬퍼가 실패한다. 채운 뒤에는 reset 하지 않는다.
     */
    private void spendIpShare(String clientIp) {
        LocalDateTime now = LocalDateTime.now(clock);
        try {
            while (true) {
                moPollThrottle.reserveDailyQuota(clientIp, now);
            }
        } catch (PhoneVerificationException.SmsPollNetworkQuotaExceededException shareSpent) {
            // 몫 도달 — 의도된 종료.
        }
    }

    @Test
    @DisplayName("하루 몫을 다 쓴 IP 의 상태 조회는 503 과 네트워크 안내 코드를 받고, 다른 IP 의 새 세션은 실제로 조회돼 인증된다")
    void statusFromIpWithSpentShareIsRejectedWhileOtherIpVerifies() {
        IssuedSession shareSpentSession = issue(SHARE_SPENT_PHONE, SHARE_SPENT_CLIENT_IP);
        spendIpShare(SHARE_SPENT_CLIENT_IP);

        requestStatus(shareSpentSession.token(), SHARE_SPENT_CLIENT_IP)
                .then().statusCode(HttpStatus.SERVICE_UNAVAILABLE.value())
                .body("code", equalTo("SMS_POLL_NETWORK_QUOTA_EXCEEDED"));

        IssuedSession otherSession = issue(OTHER_PHONE, OTHER_CLIENT_IP);
        registerInbound(OTHER_PHONE, otherSession.code());
        int consumedBeforeOtherStatus = moPollThrottle.consumedDailyCalls();

        String otherStatus = requestStatus(otherSession.token(), OTHER_CLIENT_IP)
                .then().statusCode(HttpStatus.OK.value())
                .extract().jsonPath().getString("data.status");

        assertThat(otherStatus).isEqualTo("VERIFIED");
        // 실호출 1건이 예약됐다 — 몫 검사를 건너뛴 응답이 아니다.
        assertThat(moPollThrottle.consumedDailyCalls()).isEqualTo(consumedBeforeOtherStatus + 1);
    }

    @Test
    @DisplayName("몫 초과로 거절된 조회는 세션 간격을 쓰지 않는다 — 곧바로 다시 조회해도 안내가 유지되고, 네트워크를 바꾸면 바로 인증된다")
    void rejectedStatusDoesNotConsumeSessionInterval() {
        IssuedSession session = issue(SHARE_SPENT_PHONE, SHARE_SPENT_CLIENT_IP);
        registerInbound(SHARE_SPENT_PHONE, session.code());
        spendIpShare(SHARE_SPENT_CLIENT_IP);

        // 거절이 간격을 쓰면 두 번째 조회가 200 PENDING 이 되어 안내가 화면에서 사라진다.
        for (int attempt = 0; attempt < 2; attempt++) {
            requestStatus(session.token(), SHARE_SPENT_CLIENT_IP)
                    .then().statusCode(HttpStatus.SERVICE_UNAVAILABLE.value())
                    .body("code", equalTo("SMS_POLL_NETWORK_QUOTA_EXCEEDED"));
        }

        requestStatus(session.token(), OTHER_CLIENT_IP)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.status", equalTo("VERIFIED"));
    }

    @Test
    @DisplayName("하루 몫을 다 쓴 IP 의 qr=true 발급은 실패하지 않고 qrCode=null 텍스트 안내로 강등된다")
    void qrIssuanceFromIpWithSpentShareDegradesToText() {
        spendIpShare(SHARE_SPENT_CLIENT_IP);

        given().contentType(ContentType.JSON)
                .header("X-Forwarded-For", SHARE_SPENT_CLIENT_IP)
                .body(Map.of("phone", SHARE_SPENT_PHONE))
                .when().post("/api/v1/auth/phone-verifications?qr=true")
                .then().statusCode(HttpStatus.CREATED.value())
                .body("data.qrCode", nullValue());

        // 대조군 — 몫이 남은 다른 IP 는 QR 을 그대로 받는다(번호별 쿨다운을 피하려 다른 번호).
        given().contentType(ContentType.JSON)
                .header("X-Forwarded-For", OTHER_CLIENT_IP)
                .body(Map.of("phone", OTHER_PHONE))
                .when().post("/api/v1/auth/phone-verifications?qr=true")
                .then().statusCode(HttpStatus.CREATED.value())
                .body("data.qrCode", equalTo(StubMoVerificationClient.STUB_QR_DATA_URL));
    }
}
