package com.duing.domain.assembly;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.nullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.assembly.controller.AssemblyCookie;
import com.duing.domain.assembly.entity.AssemblyPhotoKind;
import com.duing.domain.assembly.entity.AssemblyRideDirection;
import com.duing.domain.assembly.job.AssemblyPurgeJob;
import com.duing.domain.assembly.service.GeneralAssemblyContentService;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import java.io.ByteArrayOutputStream;
import java.nio.charset.StandardCharsets;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.EnumSet;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AssemblyAcceptanceTest extends IntegrationTestBase {

    private static final String TO_SCHOOL_COOKIE = AssemblyCookie.nameOf(AssemblyRideDirection.TO_SCHOOL);
    private static final byte[] JPEG = {(byte) 0xFF, (byte) 0xD8, (byte) 0xFF, (byte) 0xE0, 0, 16, 'J', 'F', 'I', 'F', 0, 1, 2};
    private static final String CHAT_URL = "https://open.kakao.com/o/sAbCdEf";

    private static final String BOUNDARY = "assembly-test-boundary";
    private static final String MULTIPART = "multipart/form-data; boundary=" + BOUNDARY;

    @LocalServerPort int port;
    @Autowired UserRepository userRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired AssemblyPurgeJob purgeJob;
    @Autowired GeneralAssemblyContentService contentService;

    private String adminToken;
    private String studentToken;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        // 테이블은 매번 비워지지만 5초 캐시는 컨텍스트와 함께 남는다.
        ((com.github.benmanes.caffeine.cache.Cache<?, ?>) ReflectionTestUtils.getField(contentService, "publicCache"))
                .invalidateAll();
        adminToken = tokenOf(UserRole.ADMIN, "20990001");
        studentToken = tokenOf(UserRole.STUDENT, "20990002");
    }

    @Test
    @DisplayName("관리자가 아무것도 입력하지 않았으면 비로그인 조회는 빈 값으로 성공한다")
    void publicOverviewIsEmptyBeforeAdminInput() {
        RestAssured.get("/api/v1/assembly").then().statusCode(200)
                .body("data.info.startsAt", nullValue())
                .body("data.info.agenda", hasSize(0))
                .body("data.quorum.current", equalTo(0))
                .body("data.quorum.target", nullValue())
                .body("data.prepaids", hasSize(0));
    }

    @Test
    @DisplayName("관리자가 저장한 내용은 캐시를 기다리지 않고 바로 공개되고, 숨긴 항목은 공개 조회에 나오지 않는다")
    void adminChangesArePublishedImmediatelyExceptHiddenItems() {
        RestAssured.get("/api/v1/assembly").then().statusCode(200);

        Map<String, Object> info = new HashMap<>();
        info.put("slogan", "  함께 모이자 ");
        info.put("startsAt", "2026-12-28T18:30:00");
        info.put("place", "");
        info.put("agenda", List.of("첫 안건", " ", "둘째\n안건"));
        admin().body(info).put("/api/v1/admin/assembly/info").then().statusCode(204);
        admin().body(quorum(120, 1500, 0, null)).put("/api/v1/admin/assembly/quorum").then().statusCode(204);
        admin().body(prepaid("카페", 50, 12, true)).post("/api/v1/admin/assembly/prepaids").then().statusCode(201);
        admin().body(prepaid("숨긴 매장", 10, 10, false)).post("/api/v1/admin/assembly/prepaids").then().statusCode(201);
        admin().body(Map.of("type", "NOTICE", "title", "공지", "body", "본문", "visible", true))
                .post("/api/v1/admin/assembly/posts").then().statusCode(201);
        admin().body(Map.of("type", "FAQ", "title", "숨긴 질문", "body", "본문", "visible", false))
                .post("/api/v1/admin/assembly/posts").then().statusCode(201);

        RestAssured.get("/api/v1/assembly").then().statusCode(200)
                .body("data.info.slogan", equalTo("함께 모이자"))
                .body("data.info.startsAt", equalTo("2026-12-28T18:30:00"))
                .body("data.info.place", nullValue())
                .body("data.info.agenda", contains("첫 안건", "둘째 안건"))
                .body("data.quorum.current", equalTo(120))
                .body("data.quorum.target", equalTo(1500))
                .body("data.prepaids.store", contains("카페"))
                .body("data.prepaids[0].remainingQuantity", equalTo(12))
                .body("data.notices.title", contains("공지"))
                .body("data.faqs", hasSize(0));
        admin().get("/api/v1/admin/assembly").then().statusCode(200)
                .body("data.prepaids", hasSize(2))
                .body("data.faqs[0].visible", equalTo(false))
                .body("data.quorumHistory[0].current", equalTo(120))
                .body("data.quorumHistory[0].changedByName", equalTo("관리자"));
    }

    @Test
    @DisplayName("다른 관리자가 먼저 바꾼 정족수는 덮어쓰지 않고 409 로 알린다")
    void staleQuorumUpdateIsRejected() {
        admin().body(quorum(100, 1500, 0, null)).put("/api/v1/admin/assembly/quorum").then().statusCode(204);

        admin().body(quorum(90, 1500, 0, null)).put("/api/v1/admin/assembly/quorum").then().statusCode(409);

        RestAssured.get("/api/v1/assembly").then().body("data.quorum.current", equalTo(100));
    }

    @Test
    @DisplayName("남은 수량이 전체 수량보다 많은 선결제는 저장되지 않는다")
    void prepaidRemainingCannotExceedTotal() {
        admin().body(prepaid("카페", 10, 11, true)).post("/api/v1/admin/assembly/prepaids").then().statusCode(400);
    }

    @Test
    @DisplayName("후원을 등록하면 바로 공개되고, 관리자 메모와 숨긴 후원은 공개 조회에 나오지 않는다")
    void donationsArePublishedWithoutAdminMemo() {
        Map<String, Object> donation = donation("핫팩 200개", true);
        donation.put("categories", List.of("WARM", "SNACK", "WARM"));
        donation.put("adminMemo", "연락처 확인함");
        long donationId = admin().body(donation).post("/api/v1/admin/assembly/donations")
                .then().statusCode(201).extract().jsonPath().getLong("data");
        admin().body(donation("숨긴 후원", false)).post("/api/v1/admin/assembly/donations").then().statusCode(201);

        String published = RestAssured.get("/api/v1/assembly").then().statusCode(200)
                .body("data.donations.title", contains("핫팩 200개"))
                .body("data.donations[0].categories", contains("SNACK", "WARM"))
                .body("data.donations[0].status", equalTo("NEEDS_CHECK"))
                .extract().asString();
        assertThat(published).doesNotContain("adminMemo", "연락처 확인함");
        admin().get("/api/v1/admin/assembly").then()
                .body("data.donations", hasSize(2)).body("data.donations[0].adminMemo", equalTo("연락처 확인함"));

        admin().body(Map.of("status", "SOLD_OUT")).put("/api/v1/admin/assembly/donations/" + donationId + "/status")
                .then().statusCode(204);
        RestAssured.get("/api/v1/assembly").then()
                .body("data.donations[0].status", equalTo("SOLD_OUT")).body("data.donations[0].title", equalTo("핫팩 200개"));

        admin().body(donation("핫팩 150개", true)).put("/api/v1/admin/assembly/donations/" + donationId).then().statusCode(204);
        RestAssured.get("/api/v1/assembly").then().body("data.donations[0].title", equalTo("핫팩 150개"));
        admin().delete("/api/v1/admin/assembly/donations/" + donationId).then().statusCode(204);
        RestAssured.get("/api/v1/assembly").then().body("data.donations", hasSize(0));
    }

    @Test
    @DisplayName("후원은 분류가 없거나 링크가 https 가 아니면 저장되지 않고, 관리자만 등록한다")
    void donationIsValidated() {
        Map<String, Object> withoutCategory = donation("후원", true);
        withoutCategory.put("categories", List.of());
        admin().body(withoutCategory).post("/api/v1/admin/assembly/donations").then().statusCode(400);
        Map<String, Object> scriptLink = donation("후원", true);
        scriptLink.put("sourceUrl", "javascript:alert(1)");
        admin().body(scriptLink).post("/api/v1/admin/assembly/donations").then().statusCode(400);
        admin().body(Map.of("status", "ENDED")).put("/api/v1/admin/assembly/donations/999/status").then().statusCode(404);
        RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken).contentType(ContentType.JSON)
                .body(donation("후원", true)).post("/api/v1/admin/assembly/donations").then().statusCode(403);
    }

    @Test
    @DisplayName("총회 관리자 API 는 비로그인 401, 일반 학생 403 이고 재학생 인증 쿠키로도 열리지 않는다")
    void adminApiRequiresAdminRole() {
        Response applied = apply("김학생", "20261234");
        Map<String, Object> body = quorum(1, 1, 0, null);

        RestAssured.given().get("/api/v1/admin/assembly/verifications").then().statusCode(401);
        member(applied).get("/api/v1/admin/assembly/verifications").then().statusCode(401);
        RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken).contentType(ContentType.JSON).body(body)
                .put("/api/v1/admin/assembly/quorum").then().statusCode(403);
        RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken)
                .get("/api/v1/admin/assembly/verifications/1/photos/STUDENT_CARD").then().statusCode(403);
    }

    @Test
    @DisplayName("신청하면 HttpOnly·Secure 쿠키와 복구 코드가 나가고, DB 에는 원문이 남지 않는다")
    void applyIssuesCookieAndStoresOnlyHashes() {
        Response applied = apply("김학생", "20261234");

        assertThat(applied.getHeader(HttpHeaders.SET_COOKIE))
                .contains(TO_SCHOOL_COOKIE + "=", "HttpOnly", "Secure", "SameSite=Lax", "Path=/");
        assertThat(applied.jsonPath().getString("data.recoveryCode")).matches("[0-9A-Z]{4}-[0-9A-Z]{4}-[0-9A-Z]{4}");
        Map<String, Object> row = jdbcTemplate.queryForMap("SELECT token_hash, recovery_hash FROM assembly_verification");
        assertThat(row.get("token_hash")).isNotEqualTo(applied.getCookie(TO_SCHOOL_COOKIE)).asString().hasSize(64);
        assertThat(row.get("recovery_hash")).asString().hasSize(64);
        member(applied).get("/api/v1/assembly/verification/me").then().statusCode(200)
                .body("data[0].status", equalTo("PENDING")).body("data[0].maskedName", equalTo("김*생"));
        RestAssured.get("/api/v1/assembly/verification/me").then().statusCode(200).body("data", hasSize(0));
    }

    @Test
    @DisplayName("동의하지 않았거나 사진·학번이 잘못된 신청은 받지 않는다")
    void invalidApplicationsAreRejected() {
        applyRequest("김학생", "20261234", false, JPEG).then().statusCode(400);
        applyRequest("김학생", "2026", true, JPEG).then().statusCode(400);
        applyRequest(" ", "20261234", true, JPEG).then().statusCode(400);
        applyRequest("김학생", "20261234", true, "<svg/>".getBytes()).then().statusCode(400);
        applyRequest("김학생", "20261234", true, java.util.Arrays.copyOf(JPEG, 512 * 1024 + 1)).then().statusCode(413);
        assertThat(count("assembly_verification")).isZero();
    }

    @ParameterizedTest
    @EnumSource(AssemblyPhotoKind.class)
    @DisplayName("학교로 온 길은 학생증·영수증·총회 현장 사진 가운데 하나라도 없으면 신청을 받지 않는다")
    void everyPhotoIsRequired(AssemblyPhotoKind missing) {
        Set<AssemblyPhotoKind> kinds = EnumSet.complementOf(EnumSet.of(missing));
        RestAssured.given().contentType(MULTIPART).body(multipartBody("김학생", "20261234", true, "TO_SCHOOL", "TAXI", kinds, JPEG))
                .post("/api/v1/assembly/verification").then().statusCode(400);
        assertThat(count("assembly_verification")).isZero();
    }

    @Test
    @DisplayName("집으로 간 길은 학생증·영수증만 받고, 현장 사진은 보내도 저장하지 않으며 방향이 택시팟에 실린다")
    void rideHomeNeedsNoVenuePhoto() {
        Response applied = RestAssured.given().contentType(MULTIPART).body(multipartBody("김학생", "20261234", true, "TO_HOME",
                        "TAXI", EnumSet.of(AssemblyPhotoKind.STUDENT_CARD, AssemblyPhotoKind.RECEIPT), JPEG))
                .post("/api/v1/assembly/verification");
        applied.then().statusCode(201);
        RestAssured.given().contentType(MULTIPART).body(multipartBody("이학생", "20265678", true, "TO_HOME", "TAXI",
                        EnumSet.allOf(AssemblyPhotoKind.class), JPEG))
                .post("/api/v1/assembly/verification").then().statusCode(201);
        assertThat(jdbcTemplate.queryForList("SELECT DISTINCT kind FROM assembly_verification_photo", String.class))
                .containsExactlyInAnyOrder("STUDENT_CARD", "RECEIPT");

        approve(pendingId("20261234")).then().statusCode(204);
        createPot(applied, "TO_HOME").then().statusCode(201);
        RestAssured.get("/api/v1/assembly/taxi-pots").then().body("data[0].direction", equalTo("TO_HOME"));
    }

    @Test
    @DisplayName("택시·기차·버스가 아닌 교통수단은 받지 않는다")
    void unknownTransportIsRejected() {
        RestAssured.given().contentType(MULTIPART)
                .body(multipartBody("김학생", "20261234", true, "TO_SCHOOL", "PLANE", EnumSet.allOf(AssemblyPhotoKind.class), JPEG))
                .post("/api/v1/assembly/verification").then().statusCode(400);
    }

    @Test
    @DisplayName("승인하면 사진이 즉시 지워지고, 이미 처리한 신청을 다시 처리하면 409 다")
    void approveDeletesPhotoAndCannotBeRepeated() {
        Response applied = apply("김학생", "20261234");
        long verificationId = pendingId("20261234");
        for (AssemblyPhotoKind kind : AssemblyPhotoKind.values()) {
            byte[] photo = admin().get(photoUrl(verificationId, kind)).then().statusCode(200).contentType("image/jpeg")
                    .header(HttpHeaders.CACHE_CONTROL, containsString("no-store")).extract().asByteArray();
            assertThat(photo).isEqualTo(photoOf(kind, JPEG));
        }
        admin().get("/api/v1/admin/assembly/verifications").then().body("data.content[0].transport", equalTo("TRAIN"));

        approve(verificationId).then().statusCode(204);

        assertThat(count("assembly_verification_photo")).isZero();
        admin().get(photoUrl(verificationId, AssemblyPhotoKind.RECEIPT)).then().statusCode(404);
        approve(verificationId).then().statusCode(409);
        admin().body(Map.of("reason", "사유")).post("/api/v1/admin/assembly/verifications/" + verificationId + "/reject")
                .then().statusCode(409);
        member(applied).get("/api/v1/assembly/verification/me").then().body("data[0].status", equalTo("APPROVED"));
    }

    @Test
    @DisplayName("거절되면 사유를 보고 다시 신청할 수 있고, 대기 중에는 거듭 신청할 수 없다")
    void rejectedApplicantCanReapplyButPendingCannot() {
        Response applied = apply("김학생", "20261234");
        memberMultipart(applied, "김학생", "20261234").post("/api/v1/assembly/verification").then().statusCode(409);
        admin().body(Map.of("reason", "사진이 흐려요"))
                .post("/api/v1/admin/assembly/verifications/" + pendingId("20261234") + "/reject").then().statusCode(204);

        member(applied).get("/api/v1/assembly/verification/me").then()
                .body("data[0].status", equalTo("REJECTED")).body("data[0].rejectReason", equalTo("사진이 흐려요"));
        assertThat(count("assembly_verification_photo")).isZero();
        memberMultipart(applied, "김학생", "20261234").post("/api/v1/assembly/verification").then().statusCode(201);
    }

    @Test
    @DisplayName("복구 코드로 새 브라우저에서 인증을 되찾으면 전 브라우저의 쿠키는 풀린다")
    void recoveryRotatesToken() {
        Response applied = apply("김학생", "20261234");
        approve(pendingId("20261234")).then().statusCode(204);
        String recoveryCode = applied.jsonPath().getString("data.recoveryCode").toLowerCase();

        recover("20261234", "AAAA-AAAA-AAAA").then().statusCode(404);
        recover("20269999", recoveryCode).then().statusCode(404);
        Response recovered = recover("20261234", recoveryCode);

        recovered.then().statusCode(200).body("data.status", equalTo("APPROVED")).body("data.direction", equalTo("TO_SCHOOL"));
        member(recovered).get("/api/v1/assembly/verification/me").then().body("data[0].status", equalTo("APPROVED"));
        member(applied).get("/api/v1/assembly/verification/me").then().body("data", hasSize(0));
    }

    @Test
    @DisplayName("한 학번의 복구 코드는 분당 5번까지만 맞혀 볼 수 있다")
    void recoveryAttemptsAreLimitedPerStudent() {
        for (int attempt = 0; attempt < 5; attempt++) {
            recover("20261234", "AAAA-AAAA-AAAA").then().statusCode(404);
        }
        recover("20261234", "AAAA-AAAA-AAAA").then().statusCode(429);
    }

    @Test
    @DisplayName("쿠키를 잃고 다시 신청해 승인되면 참여 중이던 택시팟이 새 브라우저로 이어지고, 옛 쿠키는 풀린다")
    void reapprovalOfSameStudentTakesOverActiveTaxiPot() {
        Response first = approvedMember("김학생", "20261234");
        createPot(first).then().statusCode(201);

        Response second = apply("김학생", "20261234");
        approve(pendingId("20261234")).then().statusCode(204);

        member(second).get("/api/v1/assembly/taxi-pots/mine").then().statusCode(200).body("data[0].role", equalTo("CREATOR"));
        member(second).get("/api/v1/assembly/verification/me").then().body("data[0].status", equalTo("APPROVED"));
        member(first).get("/api/v1/assembly/verification/me").then().body("data", hasSize(0));
        assertThat(count("assembly_verification")).isEqualTo(1);
        assertThat(count("assembly_verification_photo")).isZero();
    }

    @Test
    @DisplayName("승인되지 않은 사람은 택시팟을 만들거나 참여할 수 없지만 목록은 누구나 본다")
    void taxiWritesRequireApproval() {
        Response pending = apply("김학생", "20261234");

        createPot(pending).then().statusCode(403).body("code", equalTo("ASSEMBLY_VERIFICATION_REQUIRED"));
        RestAssured.given().contentType(ContentType.JSON).body(pot("TO_SCHOOL", CHAT_URL, nowKst().plusHours(1)))
                .post("/api/v1/assembly/taxi-pots").then().statusCode(403);
        member(pending).get("/api/v1/assembly/taxi-pots/mine").then().statusCode(200).body("data", hasSize(0));
        RestAssured.get("/api/v1/assembly/taxi-pots").then().statusCode(200).body("data", hasSize(0));
    }

    @Test
    @DisplayName("졸업생은 인증 없이 후원하고, 오픈채팅 링크는 매칭된 두 사람만 보며 연락처는 재학생에게도 보이지 않는다")
    void openChatUrlIsVisibleOnlyToMatchedMembers() {
        Response creator = approvedMember("김하나", "20261111");
        Response outsider = approvedMember("박세엣", "20263333");
        long potId = createPot(creator).jsonPath().getLong("data");

        Response sponsored = sponsor(potId, "010-1234-5678");

        sponsored.then().statusCode(200).body("data.openChatUrl", equalTo(CHAT_URL))
                .body("data.role", equalTo("SPONSOR")).body("data.status", equalTo("MATCHED"));
        assertThat(sponsored.getHeader(HttpHeaders.SET_COOKIE)).contains("HttpOnly", "Secure", "SameSite=Lax");
        RestAssured.get("/api/v1/assembly/taxi-pots").then().statusCode(200)
                .body("data[0].status", equalTo("MATCHED")).body(not(containsString("open.kakao.com")))
                .body(not(containsString("20261111"))).body(not(containsString("박졸업")));
        member(creator).get("/api/v1/assembly/taxi-pots/mine").then().body("data[0].openChatUrl", equalTo(CHAT_URL))
                .body("data[0].sponsorName", equalTo("박졸업")).body(not(containsString("5678")));
        sponsorOf(sponsored).get("/api/v1/assembly/taxi-pots/sponsored").then().body("data[0].openChatUrl", equalTo(CHAT_URL));
        RestAssured.get("/api/v1/assembly/taxi-pots/sponsored").then().statusCode(200).body("data", hasSize(0));
        member(outsider).get("/api/v1/assembly/taxi-pots/mine").then().body("data", hasSize(0));
        sponsor(potId, "010-9999-0000").then().statusCode(409);
        assertThat(jdbcTemplate.queryForObject("SELECT sponsor_token_hash FROM assembly_taxi_participant WHERE seat = 2",
                String.class)).isNotEqualTo(sponsored.getCookie(AssemblyCookie.SPONSOR_NAME));
    }

    @Test
    @DisplayName("동의하지 않았거나 연락처가 잘못된 후원은 받지 않는다")
    void sponsorRequestIsValidated() {
        String url = "/api/v1/assembly/taxi-pots/" + createPot(approvedMember("김하나", "20261111")).jsonPath().getLong("data") + "/sponsor";
        RestAssured.given().contentType(ContentType.JSON).body(Map.of("name", "박졸업", "contact", "01012345678", "consent", false))
                .post(url).then().statusCode(400);
        RestAssured.given().contentType(ContentType.JSON).body(Map.of("name", "박졸업", "contact", "카톡아이디", "consent", true))
                .post(url).then().statusCode(400);
    }

    @Test
    @DisplayName("한 졸업생이 여러 재학생을 후원하고, 하나를 취소해도 나머지 후원은 그대로다")
    void sponsorCanSupportSeveralStudents() {
        long first = createPot(approvedMember("김하나", "20261111")).jsonPath().getLong("data");
        long second = createPot(approvedMember("이두울", "20262222")).jsonPath().getLong("data");
        Response sponsored = sponsor(first, "010-1234-5678");
        sponsorOf(sponsored).contentType(ContentType.JSON).body(Map.of("name", "박졸업", "contact", "01012345678", "consent", true))
                .post("/api/v1/assembly/taxi-pots/" + second + "/sponsor").then().statusCode(200);
        sponsorOf(sponsored).get("/api/v1/assembly/taxi-pots/sponsored").then()
                .body("data.id", contains((int) second, (int) first)).body("data.openChatUrl", contains(CHAT_URL, CHAT_URL));

        sponsorOf(sponsored).delete("/api/v1/assembly/taxi-pots/" + first + "/sponsorship").then().statusCode(204);

        sponsorOf(sponsored).get("/api/v1/assembly/taxi-pots/sponsored").then().body("data.id", contains((int) second));
        RestAssured.get("/api/v1/assembly/taxi-pots").then()
                .body("data.id", contains((int) first, (int) second)).body("data.status", contains("OPEN", "MATCHED"));
    }

    @Test
    @DisplayName("우리가 발급하지 않은 후원 쿠키 값은 후원 토큰으로 쓰지 않는다")
    void forgedSponsorCookieIsNotAdopted() {
        long potId = createPot(approvedMember("김하나", "20261111")).jsonPath().getLong("data");

        Response sponsored = RestAssured.given().cookie(AssemblyCookie.SPONSOR_NAME, "known-value")
                .header(HttpHeaders.ORIGIN, "http://localhost:3000").contentType(ContentType.JSON)
                .body(Map.of("name", "박졸업", "contact", "01012345678", "consent", true))
                .post("/api/v1/assembly/taxi-pots/" + potId + "/sponsor");

        sponsored.then().statusCode(200);
        assertThat(sponsored.getCookie(AssemblyCookie.SPONSOR_NAME)).isNotEqualTo("known-value");
    }

    @Test
    @DisplayName("거절된 신청의 복구 코드로는 불러올 수 없다")
    void rejectedVerificationIsNotRecoverable() {
        String recoveryCode = apply("홍길동", "20261234").jsonPath().getString("data.recoveryCode");
        jdbcTemplate.update("UPDATE assembly_verification SET status = 'REJECTED'");

        recover("20261234", recoveryCode).then().statusCode(404);
    }

    @Test
    @DisplayName("한 재학생이 학교로·집으로 방향마다 따로 인증받아 글을 하나씩 올린다")
    void studentPostsOnePotPerDirection() {
        Response toSchool = approvedMember("김하나", "20261111");
        createPot(toSchool).then().statusCode(201);
        createPot(toSchool, "TO_HOME").then().statusCode(403);

        Response toHome = member(toSchool).contentType(MULTIPART).body(multipartBody("김하나", "20261111", true, "TO_HOME", "BUS",
                EnumSet.of(AssemblyPhotoKind.STUDENT_CARD, AssemblyPhotoKind.RECEIPT), JPEG)).post("/api/v1/assembly/verification");
        toHome.then().statusCode(201);
        approve(pendingId("20261111")).then().statusCode(204);

        RequestSpecification both = member(toSchool).cookies(toHome.getCookies());
        both.contentType(ContentType.JSON).body(pot("TO_HOME", CHAT_URL, nowKst().minusHours(1)))
                .post("/api/v1/assembly/taxi-pots").then().statusCode(201);
        createPot(toSchool).then().statusCode(409);
        createPot(toHome, "TO_HOME").then().statusCode(409);
        member(toSchool).cookies(toHome.getCookies()).get("/api/v1/assembly/taxi-pots/mine").then()
                .body("data.direction", contains("TO_SCHOOL", "TO_HOME")).body("data.transport", contains("TRAIN", "BUS"));
        member(toSchool).cookies(toHome.getCookies()).get("/api/v1/assembly/verification/me").then()
                .body("data.direction", contains("TO_SCHOOL", "TO_HOME")).body("data.status", contains("APPROVED", "APPROVED"));
    }

    @Test
    @DisplayName("졸업생이 취소하면 다시 모집하고, 재학생은 매칭 전에만 취소할 수 있다")
    void withdrawingReopensAndCreatorCancelsOnlyBeforeMatch() {
        Response creator = approvedMember("김하나", "20261111");
        long potId = createPot(creator).jsonPath().getLong("data");
        String sponsorship = "/api/v1/assembly/taxi-pots/" + potId + "/sponsorship";
        String participation = "/api/v1/assembly/taxi-pots/" + potId + "/participation";

        Response sponsored = sponsor(potId, "01012345678");
        RestAssured.delete(sponsorship).then().statusCode(404);
        member(creator).delete(participation).then().statusCode(409);
        createPot(creator).then().statusCode(409);
        sponsorOf(sponsored).delete(sponsorship).then().statusCode(204);
        RestAssured.get("/api/v1/assembly/taxi-pots").then().body("data[0].status", equalTo("OPEN"));
        sponsorOf(sponsored).get("/api/v1/assembly/taxi-pots/sponsored").then().body("data", hasSize(0));

        member(creator).delete(participation).then().statusCode(204);
        RestAssured.get("/api/v1/assembly/taxi-pots").then().body("data", hasSize(0));
        sponsor(potId, "01012345678").then().statusCode(409);
        long next = createPot(creator).jsonPath().getLong("data");
        sponsor(next, "01012345678").then().statusCode(200);
    }

    @Test
    @DisplayName("한 글을 함께 눌러 실패한 졸업생들이 같은 IP 의 다른 졸업생을 막지 않는다")
    void failedSponsorTriesDoNotBlockOthersOnSameIp() {
        long first = createPot(approvedMember("김하나", "20261111")).jsonPath().getLong("data");
        long second = createPot(approvedMember("이두울", "20262222")).jsonPath().getLong("data");
        sponsor(first, "01000000000").then().statusCode(200);
        for (int number = 1; number <= 35; number++) {
            sponsor(first, String.format("010000000%02d", number)).then().statusCode(409);
        }

        sponsor(second, "01099999999").then().statusCode(200);
    }

    @Test
    @DisplayName("택시팟에는 인증 때 고른 교통수단이 실리고, 후원을 기다리는 글이 매칭된 글보다 먼저 나온다")
    void listShowsTransportAndWaitingPotsFirst() {
        long matched = createPot(approvedMember("김하나", "20261111")).jsonPath().getLong("data");
        long waiting = createPot(approvedMember("이두울", "20262222")).jsonPath().getLong("data");
        sponsor(matched, "01012345678").then().statusCode(200);

        RestAssured.get("/api/v1/assembly/taxi-pots").then()
                .body("data.id", contains((int) waiting, (int) matched))
                .body("data.transport", contains("TRAIN", "TRAIN"));
    }

    @ParameterizedTest
    @ValueSource(strings = {"javascript:alert(1)", "http://open.kakao.com/o/a", "https://open.kakao.com.evil.com/o/a",
            "https://open.kakao.com@evil.com/o/a", "https://evil.com/https://open.kakao.com/o/a", "https://open.kakao.com/"})
    @DisplayName("https 의 카카오톡 오픈채팅 주소가 아니면 택시팟을 만들 수 없다")
    void onlyKakaoOpenChatUrlsAreAccepted(String openChatUrl) {
        Response creator = approvedMember("김하나", "20261111");
        member(creator).contentType(ContentType.JSON).body(pot("TO_SCHOOL", openChatUrl, nowKst().minusHours(2)))
                .post("/api/v1/assembly/taxi-pots").then().statusCode(400);
    }

    @Test
    @DisplayName("탄 시각은 7일 안의 지난 시각만 받는다")
    void rideMustBeInThePastSevenDays() {
        Response creator = approvedMember("김하나", "20261111");
        for (LocalDateTime departAt : List.of(nowKst().plusMinutes(5), nowKst().minusDays(8))) {
            member(creator).contentType(ContentType.JSON).body(pot("TO_SCHOOL", CHAT_URL, departAt))
                    .post("/api/v1/assembly/taxi-pots").then().statusCode(400);
        }
    }

    @Test
    @DisplayName("재학생이 적은 교통비가 공개 목록에 나오고, 비었거나 1원~1,000,000원을 벗어나면 받지 않는다")
    void fareIsRequiredAndPublished() {
        Response creator = approvedMember("김하나", "20261111");
        for (Object fare : new Object[]{null, 0, 1_000_001}) {
            Map<String, Object> body = new HashMap<>(pot("TO_SCHOOL", CHAT_URL, nowKst().minusHours(2)));
            body.put("fare", fare);
            member(creator).contentType(ContentType.JSON).body(body).post("/api/v1/assembly/taxi-pots").then().statusCode(400);
        }
        createPot(creator).then().statusCode(201);
        RestAssured.get("/api/v1/assembly/taxi-pots").then().body("data[0].fare", equalTo(12_300));
    }

    @Test
    @DisplayName("관리자가 강제 종료하면 두 사람의 자리가 비고, 목록에서 참여자를 확인할 수 있다")
    void adminCanCloseTaxiPot() {
        Response creator = approvedMember("김하나", "20261111");
        long potId = createPot(creator).jsonPath().getLong("data");
        sponsor(potId, "010-1234-5678").then().statusCode(200);

        admin().body(Map.of("reason", "부적절한 내용")).post("/api/v1/admin/assembly/taxi-pots/" + potId + "/close")
                .then().statusCode(204);

        admin().get("/api/v1/admin/assembly/taxi-pots?status=CLOSED").then().statusCode(200)
                .body("data.content[0].members[0].studentId", equalTo("20261111"))
                .body("data.content[0].members[0].role", equalTo("CREATOR"))
                .body("data.content[0].members[1].role", equalTo("SPONSOR"))
                .body("data.content[0].members[1].name", equalTo("박졸업"))
                .body("data.content[0].members[1].contact", equalTo("01012345678"));
        createPot(creator).then().statusCode(201);
    }

    @Test
    @DisplayName("택시팟 참여 중에는 인증 정보를 지울 수 없고, 나간 뒤에는 이름·학번이 바로 지워진다")
    void deletingMyVerificationRequiresLeavingTaxiPot() {
        Response creator = approvedMember("김하나", "20261111");
        long potId = createPot(creator).jsonPath().getLong("data");
        member(creator).delete("/api/v1/assembly/verification/me?direction=TO_SCHOOL").then().statusCode(409);
        member(creator).delete("/api/v1/assembly/taxi-pots/" + potId + "/participation").then().statusCode(204);

        member(creator).delete("/api/v1/assembly/verification/me?direction=TO_SCHOOL").then().statusCode(204);

        assertThat(count("assembly_verification")).isZero();
    }

    @Test
    @DisplayName("7일이 지난 인증과 사진·그 사람이 올린 택시팟은 행째 지워지고, 그보다 새것은 남는다")
    void purgeDeletesRowsOlderThanSevenDays() {
        Response old = approvedMember("김하나", "20261111");
        createPot(old).then().statusCode(201);
        apply("이두울", "20262222");
        jdbcTemplate.update("UPDATE assembly_verification SET created_at = created_at - INTERVAL '169 hours'");
        apply("박세엣", "20263333");

        purgeJob.purge();

        assertThat(jdbcTemplate.queryForList("SELECT student_id FROM assembly_verification", String.class))
                .containsExactly("20263333");
        assertThat(count("assembly_verification_photo")).isEqualTo(3);
        assertThat(count("assembly_taxi_pot")).isZero();
        assertThat(count("assembly_taxi_participant")).isZero();
    }

    @Test
    @DisplayName("후원 의사는 브라우저마다 한 명으로 하루만 세고, 후원을 해도 남으며, 거두면 빠진다")
    void sponsorIntentIsCountedOncePerBrowser() {
        String url = "/api/v1/assembly/sponsor-intent";
        Response declared = RestAssured.post(url);
        declared.then().statusCode(204);
        assertThat(declared.getHeader(HttpHeaders.SET_COOKIE)).contains("HttpOnly", "Secure", "SameSite=Lax");
        member(declared).post(url).then().statusCode(204);
        RestAssured.post(url).then().statusCode(204);
        // 우리가 발급하지 않은 값은 새 토큰으로 바꾼다.
        assertThat(RestAssured.given().cookie(AssemblyCookie.INTENT_NAME, "known-value")
                .header(HttpHeaders.ORIGIN, "http://localhost:3000").post(url).getCookie(AssemblyCookie.INTENT_NAME))
                .isNotEqualTo("known-value");
        RestAssured.get(url).then().body("data.count", equalTo(3)).body("data.mine", equalTo(false));

        long potId = createPot(approvedMember("김하나", "20261111")).jsonPath().getLong("data");
        member(declared).contentType(ContentType.JSON)
                .body(Map.of("name", "박졸업", "contact", "01012345678", "consent", true))
                .post("/api/v1/assembly/taxi-pots/" + potId + "/sponsor").then().statusCode(200);
        member(declared).get(url).then().body("data.count", equalTo(3)).body("data.mine", equalTo(true));

        RestAssured.given().cookies(declared.getCookies()).header(HttpHeaders.ORIGIN, "https://evil.example")
                .delete(url).then().statusCode(403);
        member(declared).delete(url).then().statusCode(204);
        member(declared).get(url).then().body("data.count", equalTo(2)).body("data.mine", equalTo(false));

        jdbcTemplate.update("UPDATE assembly_sponsor_intent SET created_at = created_at - INTERVAL '25 hours'");
        RestAssured.get(url).then().body("data.count", equalTo(0));
        jdbcTemplate.update("UPDATE assembly_sponsor_intent SET created_at = created_at - INTERVAL '7 days'");
        purgeJob.purge();
        assertThat(count("assembly_sponsor_intent")).isZero();
    }

    @Test
    @DisplayName("재학생 인증 쿠키로 보내는 쓰기 요청은 허용된 출처가 아니면 거절된다")
    void cookieWritesRequireAllowedOrigin() {
        Response creator = approvedMember("김하나", "20261111");
        RestAssured.given().cookies(creator.getCookies())
                .header(HttpHeaders.ORIGIN, "https://evil.example")
                .delete("/api/v1/assembly/verification/me?direction=TO_SCHOOL").then().statusCode(403);
        assertThat(count("assembly_verification")).isEqualTo(1);
    }

    private String tokenOf(UserRole role, String studentId) {
        User user = userRepository.save(User.create(studentId, role == UserRole.ADMIN ? "관리자" : "학생", "h", role,
                Grade.FRESHMAN, College.IT_ENGINEERING, "미설정", "010-0000-0000", nowKst()));
        return jwtTokenProvider.createToken(user.getId(), role.name());
    }

    private RequestSpecification admin() {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken).contentType(ContentType.JSON);
    }

    private RequestSpecification member(Response issued) {
        return RestAssured.given().cookies(issued.getCookies())
                .header(HttpHeaders.ORIGIN, "http://localhost:3000");
    }

    private RequestSpecification sponsorOf(Response sponsored) {
        return RestAssured.given().cookie(AssemblyCookie.SPONSOR_NAME, sponsored.getCookie(AssemblyCookie.SPONSOR_NAME))
                .header(HttpHeaders.ORIGIN, "http://localhost:3000");
    }

    private Response sponsor(long potId, String contact) {
        return RestAssured.given().contentType(ContentType.JSON)
                .body(Map.of("name", "박졸업", "contact", contact, "consent", true))
                .post("/api/v1/assembly/taxi-pots/" + potId + "/sponsor");
    }

    private RequestSpecification memberMultipart(Response issued, String name, String studentId) {
        return member(issued).contentType(MULTIPART).body(multipartBody(name, studentId, true, "TO_SCHOOL", "TRAIN", EnumSet.allOf(AssemblyPhotoKind.class), JPEG));
    }

    private Response applyRequest(String name, String studentId, boolean consent, byte[] photo) {
        return RestAssured.given().contentType(MULTIPART)
                .body(multipartBody(name, studentId, consent, "TO_SCHOOL", "TRAIN", EnumSet.allOf(AssemblyPhotoKind.class), photo))
                .post("/api/v1/assembly/verification");
    }

    // RestAssured 의 multiPart() 는 길이 없이(chunked) 보내 본문 크기 필터가 413 으로 막는다 — 브라우저처럼 길이를 싣도록 직접 만든다.
    private static byte[] multipartBody(String name, String studentId, boolean consent, String direction, String transport,
                                        Set<AssemblyPhotoKind> kinds, byte[] photo) {
        ByteArrayOutputStream body = new ByteArrayOutputStream();
        Map.of("name", name, "studentId", studentId, "consent", String.valueOf(consent), "direction", direction,
                        "transport", transport)
                .forEach((field, value) -> body.writeBytes(("--" + BOUNDARY + "\r\nContent-Disposition: form-data; name=\""
                        + field + "\"\r\n\r\n" + value + "\r\n").getBytes(StandardCharsets.UTF_8)));
        for (AssemblyPhotoKind kind : kinds) {
            String field = switch (kind) {
                case STUDENT_CARD -> "studentCardPhoto";
                case RECEIPT -> "receiptPhoto";
                case VENUE -> "venuePhoto";
            };
            body.writeBytes(("--" + BOUNDARY + "\r\nContent-Disposition: form-data; name=\"" + field
                    + "\"; filename=\"photo.jpg\"\r\nContent-Type: image/jpeg\r\n\r\n").getBytes(StandardCharsets.UTF_8));
            body.writeBytes(photoOf(kind, photo));
            body.writeBytes("\r\n".getBytes(StandardCharsets.UTF_8));
        }
        body.writeBytes(("--" + BOUNDARY + "--\r\n").getBytes(StandardCharsets.UTF_8));
        return body.toByteArray();
    }

    // 세 사진이 서로 바뀌어 저장되면 드러나도록 끝 바이트를 종류마다 다르게 한다.
    private static byte[] photoOf(AssemblyPhotoKind kind, byte[] photo) {
        byte[] content = photo.clone();
        content[content.length - 1] = (byte) kind.ordinal();
        return content;
    }

    private static String photoUrl(long verificationId, AssemblyPhotoKind kind) {
        return "/api/v1/admin/assembly/verifications/" + verificationId + "/photos/" + kind;
    }

    private Response apply(String name, String studentId) {
        Response applied = applyRequest(name, studentId, true, JPEG);
        applied.then().statusCode(201);
        return applied;
    }

    private long pendingId(String studentId) {
        return jdbcTemplate.queryForObject(
                "SELECT id FROM assembly_verification WHERE student_id = ? AND status = 'PENDING'", Long.class, studentId);
    }

    private Response approve(long verificationId) {
        return admin().post("/api/v1/admin/assembly/verifications/" + verificationId + "/approve");
    }

    private Response approvedMember(String name, String studentId) {
        Response applied = apply(name, studentId);
        approve(pendingId(studentId)).then().statusCode(204);
        return applied;
    }

    private Response recover(String studentId, String recoveryCode) {
        return RestAssured.given().contentType(ContentType.JSON)
                .body(Map.of("studentId", studentId, "recoveryCode", recoveryCode))
                .post("/api/v1/assembly/verification/recover");
    }

    private Response createPot(Response issued) {
        return createPot(issued, "TO_SCHOOL");
    }

    private Response createPot(Response issued, String direction) {
        return member(issued).contentType(ContentType.JSON).body(pot(direction, CHAT_URL, nowKst().minusHours(2)))
                .post("/api/v1/assembly/taxi-pots");
    }

    private static Map<String, Object> pot(String direction, String openChatUrl, LocalDateTime departAt) {
        return Map.of("direction", direction, "origin", "정문", "destination", "역", "departAt", departAt.withNano(0).toString(), "fare", 12_300,
                "openChatUrl", openChatUrl);
    }

    private static Map<String, Object> quorum(int current, Integer target, int expectedCurrent, Integer expectedTarget) {
        Map<String, Object> body = new HashMap<>();
        body.put("current", current);
        body.put("target", target);
        body.put("expectedCurrent", expectedCurrent);
        body.put("expectedTarget", expectedTarget);
        return body;
    }

    private static Map<String, Object> donation(String title, boolean visible) {
        return new HashMap<>(Map.of("title", title, "categories", List.of("WARM"), "content", "핫팩 200개",
                "status", "NEEDS_CHECK", "visible", visible));
    }

    private static Map<String, Object> prepaid(String store, int total, int remaining, boolean visible) {
        return Map.of("store", store, "item", "아메리카노", "totalQuantity", total, "remainingQuantity", remaining,
                "visible", visible);
    }

    private int count(String table) {
        return jdbcTemplate.queryForObject("SELECT count(*) FROM " + table, Integer.class);
    }

    private static LocalDateTime nowKst() {
        return LocalDateTime.now(ZoneId.of("Asia/Seoul"));
    }
}
