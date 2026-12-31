package com.duing.domain.clubregistration.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubregistration.entity.ClubRegistrationOfficerRole;
import com.duing.domain.clubregistration.event.ClubRegistrationSubmittedEvent;
import com.duing.domain.clubregistration.exception.ClubRegistrationException;
import com.duing.domain.clubregistration.service.ClubRegistrationService;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationMember;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import com.duing.global.crypto.ClubRegistrationCipher;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.entity.UploadedObject;
import com.duing.global.file.entity.UploadedObjectStatus;
import com.duing.global.file.repository.UploadedObjectRepository;
import com.duing.global.monitoring.event.ClubCreatedEvent;
import com.duing.global.time.TimeMapper;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.nio.charset.StandardCharsets;
import java.time.Clock;
import java.time.Instant;
import java.util.Base64;
import java.util.List;
import java.util.Map;
import java.util.UUID;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.event.ApplicationEvents;
import org.springframework.test.context.event.RecordApplicationEvents;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@RecordApplicationEvents
class ClubRegistrationSubmitControllerTest extends IntegrationTestBase {

    private static final String STUB_PREFIX = "/files/stub/";
    private static final String REQUESTER_STUDENT_ID = "20261001";

    @LocalServerPort int port;
    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired UploadedObjectRepository uploadedObjectRepository;
    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubRegistrationCipher clubRegistrationCipher;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired ApplicationEvents applicationEvents;
    @Autowired ObjectMapper objectMapper;
    @Autowired Clock clock;

    private User requester;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        requester = userRepository.save(ClubRegistrationFixture.student(REQUESTER_STUDENT_ID));
    }

    @Test
    @DisplayName("종교 동아리의 민감정보 별도 동의는 신청 자료에 남고, 대상이 아닌 신청은 보내도 남기지 않는다")
    void storesSensitiveConsentOnlyForReligionClub() {
        ClubRegistrationFixture.Builder religion =
                ClubRegistrationFixture.central("두잉선교회", REQUESTER_STUDENT_ID, 25);
        religion.division = "종교";
        religion.sensitiveConsent = true;
        User otherRequester = userRepository.save(ClubRegistrationFixture.student("20261002"));
        ClubRegistrationFixture.Builder academic = ClubRegistrationFixture.central("두잉개발회", "20261002", 25);
        academic.sensitiveConsent = true;

        Long religionClubId = submit(requester, religion.toRequestBody())
                .statusCode(HttpStatus.CREATED.value()).extract().jsonPath().getLong("data.clubId");
        Long academicClubId = submit(otherRequester, academic.toRequestBody())
                .statusCode(HttpStatus.CREATED.value()).extract().jsonPath().getLong("data.clubId");

        assertThat(storedSensitiveConsent(religionClubId)).isTrue();
        assertThat(storedSensitiveConsent(academicClubId)).isFalse();
    }

    private Boolean storedSensitiveConsent(Long clubId) {
        return jdbcTemplate.queryForObject(
                "SELECT sensitive_consent FROM club_registration WHERE club_id = ?", Boolean.class, clubId);
    }

    @Test
    @DisplayName("중앙동아리 신청을 내면 201 과 동아리 id 를 받고 승인 대기 동아리·회장 회원·암호화된 신청 자료가 생긴다")
    void centralSubmissionCreatesPendingClubAndEncryptedDetails() {
        Long clubId = submit(requester,
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toRequestBody())
                .statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data.clubId");

        Map<String, Object> club = jdbcTemplate.queryForMap(
                "SELECT status, central_club, division, tagline FROM club WHERE id = ?", clubId);
        assertThat(club.get("status")).isEqualTo("PENDING_APPROVAL");
        assertThat(club.get("central_club")).isEqualTo(true);
        assertThat(club.get("division")).isEqualTo("학술");
        assertThat(club.get("tagline")).isEqualTo("함께 코딩해요");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT role FROM club_member WHERE club_id = ? AND user_id = ? AND deleted_at IS NULL",
                String.class, clubId, requester.getId())).isEqualTo("LEADER");

        Map<String, Object> registration = jdbcTemplate.queryForMap(
                "SELECT requester_user_id, member_count, min_members_required, encrypted_details, "
                        + "advisor_consent_confirmed, bylaws_covers_finance, consented_at, cancelled_at "
                        + "FROM club_registration WHERE club_id = ?", clubId);
        assertThat(registration.get("requester_user_id")).isEqualTo(requester.getId());
        assertThat(registration.get("member_count")).isEqualTo(25);
        assertThat(registration.get("min_members_required")).isEqualTo(25);
        assertThat(registration.get("advisor_consent_confirmed")).isEqualTo(true);
        assertThat(registration.get("bylaws_covers_finance")).isEqualTo(true);
        assertThat(registration.get("consented_at")).isNotNull();
        assertThat(registration.get("cancelled_at")).isNull();
        String encryptedDetails = (String) registration.get("encrypted_details");
        assertThat(encryptedDetails).as("DB 에는 평문 명단이 없다")
                .doesNotContain("회원2").doesNotContain("20250001").doesNotContain("010-1000-").doesNotContain("김지도");
        // 토큰을 풀어 원시 바이트에도 명단 값의 UTF-8 바이트가 없어야 한다 — base64 인코딩만 한 '암호화'는 여기서 걸린다.
        String rawTokenBytes = new String(Base64.getDecoder().decode(encryptedDetails), StandardCharsets.ISO_8859_1);
        for (String rosterValue : List.of("회원2", "20250001", "010-1000-", "김지도")) {
            assertThat(rawTokenBytes).as("암호문 바이트에 평문 명단 값이 없다")
                    .doesNotContain(new String(rosterValue.getBytes(StandardCharsets.UTF_8), StandardCharsets.ISO_8859_1));
        }
        assertThat(clubRegistrationCipher.decrypt(encryptedDetails, clubId))
                .contains("\"studentId\":\"20250001\"").contains("\"officerRole\":\"LEADER\"").contains("김지도");
    }

    @Test
    @DisplayName("단과대 신청은 회원 수 숫자만으로 접수되고 지도교수가 없으면 암호문 칸이 비며 회칙 체크는 받은 그대로 저장된다")
    void collegeSubmissionStoresNumbersOnly() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.bylawsText = "제1조 목적";
        builder.bylawsCoversMembership = true;

        Long clubId = submit(requester, builder.toRequestBody())
                .statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data.clubId");

        Map<String, Object> registration = jdbcTemplate.queryForMap(
                "SELECT central_club, member_count, min_members_required, encrypted_details, bylaws_text, "
                        + "bylaws_covers_membership, bylaws_covers_officers FROM club_registration WHERE club_id = ?",
                clubId);
        assertThat(registration.get("central_club")).isEqualTo(false);
        assertThat(registration.get("member_count")).isEqualTo(7);
        assertThat(registration.get("min_members_required")).isEqualTo(1);
        assertThat(registration.get("encrypted_details")).isNull();
        assertThat(registration.get("bylaws_text")).isEqualTo("제1조 목적");
        assertThat(registration.get("bylaws_covers_membership")).isEqualTo(true);
        assertThat(registration.get("bylaws_covers_officers")).isEqualTo(false);
        assertThat(jdbcTemplate.queryForObject("SELECT college FROM club WHERE id = ?", String.class, clubId))
                .isEqualTo("IT_ENGINEERING");
    }

    @Test
    @DisplayName("단과대 신청이 지도교수 없이 승낙 체크만 보내면 승낙 확인은 false 로 저장된다")
    void collegeConsentWithoutAdvisorIsStoredFalse() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.advisorConsentConfirmed = true;

        Long clubId = submit(requester, builder.toRequestBody())
                .statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data.clubId");

        assertThat(jdbcTemplate.queryForObject(
                "SELECT advisor_consent_confirmed FROM club_registration WHERE club_id = ?", Boolean.class, clubId))
                .isFalse();
    }

    @Test
    @DisplayName("단과대 신청이 이름·소속이 모두 빈 지도교수를 보내면 지도교수 없이 접수된다")
    void collegeBlankAdvisorIsStoredAsAbsent() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.advisor = new ClubRegistrationAdvisor("", "");
        builder.advisorConsentConfirmed = true;

        Long clubId = submit(requester, builder.toRequestBody())
                .statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data.clubId");

        Map<String, Object> registration = jdbcTemplate.queryForMap(
                "SELECT advisor_consent_confirmed, encrypted_details FROM club_registration WHERE club_id = ?",
                clubId);
        assertThat(registration.get("advisor_consent_confirmed")).isEqualTo(false);
        // 지도교수가 없는 단과대는 암호화할 자료가 없어 암호문 칸이 빈다(지도교수 미입력과 같은 저장 결과).
        assertThat(registration.get("encrypted_details")).isNull();
    }

    @Test
    @DisplayName("단과대 신청에 지도교수를 적으면 빈 명단과 지도교수만 암호문으로 저장된다")
    void collegeAdvisorIsStoredEncrypted() throws Exception {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.advisor = new ClubRegistrationAdvisor("박지도", "전자공학과");
        builder.advisorConsentConfirmed = true;

        Long clubId = submit(requester, builder.toRequestBody())
                .statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data.clubId");

        String encryptedDetails = jdbcTemplate.queryForObject(
                "SELECT encrypted_details FROM club_registration WHERE club_id = ?", String.class, clubId);
        assertThat(encryptedDetails).isNotNull().doesNotContain("박지도").doesNotContain("전자공학과");
        ClubRegistrationDetails details = objectMapper.readValue(
                clubRegistrationCipher.decrypt(encryptedDetails, clubId), ClubRegistrationDetails.class);
        assertThat(details.members()).isEmpty();
        assertThat(details.advisor()).isEqualTo(new ClubRegistrationAdvisor("박지도", "전자공학과"));
    }

    @Test
    @DisplayName("중앙동아리 회칙이 정확히 20,000자면 접수되고 그대로 저장된다")
    void bylawsAtMaxLengthIsStored() {
        ClubRegistrationFixture.Builder builder =
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25);
        builder.bylawsText = "가".repeat(20_000);

        Long clubId = submit(requester, builder.toRequestBody())
                .statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data.clubId");

        assertThat(jdbcTemplate.queryForObject(
                "SELECT char_length(bylaws_text) FROM club_registration WHERE club_id = ?", Integer.class, clubId))
                .isEqualTo(20_000);
    }

    @Test
    @DisplayName("중앙동아리 명단의 회장 행 학번이 로그인한 신청자 학번과 다르면 400 이다")
    void leaderRowOfAnotherStudentIsBadRequest() {
        submit(requester, ClubRegistrationFixture.central("두잉개발회", "20269999", 25).toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("명단의 회장 행 학번은 신청자 본인의 학번이어야 합니다."));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isZero();
    }

    @Test
    @DisplayName("요건 미달이면 400 과 행 번호·항목 이름만 담은 메시지를 받고 아무것도 만들어지지 않는다")
    void requirementViolationIsBadRequestWithoutValues() {
        ClubRegistrationFixture.Builder builder =
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25);
        builder.members.set(2, new ClubRegistrationMember("회원3", "2025002X", "컴퓨터공학과", "010-1000-0002",
                ClubRegistrationOfficerRole.TREASURER));

        submit(requester, builder.toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("명단 3번째 행의 학번 형식이 올바르지 않습니다."));
        submit(requester, ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 24).toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("중앙동아리 명단은 25명 이상이어야 합니다."));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club_registration", Integer.class)).isZero();
    }

    @Test
    @DisplayName("동아리 이름에 줄바꿈이 있으면 400 이고 동아리·신청 자료는 만들어지지 않는다")
    void nameWithNewlineIsBadRequest() {
        submit(requester, ClubRegistrationFixture.college("공대밴드\n환경: production", 7).toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("동아리 이름에 줄바꿈이나 제어 문자를 넣을 수 없습니다."));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isZero();
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club_registration", Integer.class)).isZero();
    }

    @Test
    @DisplayName("명단이 300명을 넘으면 요청 모양 검사에서 400 이 난다")
    void rosterOverThreeHundredIsBadRequest() {
        submit(requester, ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 301).toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", containsString("명단은 300명 이하여야 합니다."));
    }

    @Test
    @DisplayName("임원 표시가 모르는 값이면 500 이 아니라 400 이다")
    void unknownOfficerRoleIsBadRequest() {
        Map<String, Object> body =
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toRequestBody();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> members = (List<Map<String, Object>>) body.get("members");
        members.get(3).put("officerRole", "PRESIDENT");

        submit(requester, body).statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("요청 본문을 해석할 수 없습니다."));
    }

    @Test
    @DisplayName("임원이 아닌 행의 임원 표시가 빈 문자열이면 임원 없음으로 보지 않고 본문 해석 실패 400 이며 아무것도 만들어지지 않는다")
    void emptyOfficerRoleIsBadRequest() {
        Map<String, Object> body =
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toRequestBody();
        @SuppressWarnings("unchecked")
        List<Map<String, Object>> members = (List<Map<String, Object>>) body.get("members");
        members.get(5).put("officerRole", "");

        submit(requester, body).statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("요청 본문을 해석할 수 없습니다."));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isZero();
    }

    @Test
    @DisplayName("명단 행이 null 이면 500 이 아니라 행 번호와 함께 400 이다")
    void nullRosterRowIsBadRequest() {
        ClubRegistrationFixture.Builder builder =
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25);
        builder.members.set(9, null);

        submit(requester, builder.toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("명단 10번째 행이 비어 있습니다."));
    }

    @Test
    @DisplayName("로그인하지 않으면 401 이다")
    void anonymousIsUnauthorized() {
        RestAssured.given().contentType(ContentType.JSON)
                .body(ClubRegistrationFixture.college("공대밴드", 7).toRequestBody())
                .when().post("/api/v1/club-registrations")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    @Test
    @DisplayName("같은 이름의 동아리가 이미 있으면 409 이다")
    void duplicateNameIsConflict() {
        clubRepository.save(Club.create("두잉개발회", ClubCategory.ACADEMIC, "학술", "설명", null));

        submit(requester, ClubRegistrationFixture.college("두잉개발회", 7).toRequestBody())
                .statusCode(HttpStatus.CONFLICT.value())
                .body("message", equalTo("이미 존재하는 동아리 이름입니다."));
    }

    @Test
    @DisplayName("본인이 올린 동아리 로고면 접수되고 로고가 ACTIVE 가 된다")
    void ownLogoIsActivated() {
        String logoKey = seedUpload(FilePurpose.LOGO, requester.getId());
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.logoUrl = STUB_PREFIX + logoKey;

        submit(requester, builder.toRequestBody()).statusCode(HttpStatus.CREATED.value());

        assertThat(uploadedObjectRepository.findByStorageKey(logoKey).orElseThrow().getStatus())
                .isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("다른 사람이 올린 로고·외부 URL·동아리 로고가 아닌 업로드(문의 첨부)는 400 이고 업로드 상태는 그대로다")
    void foreignLogoIsRejected() {
        User stranger = userRepository.save(UserFixture.unique());
        String strangersLogo = seedUpload(FilePurpose.LOGO, stranger.getId());
        String ownInquiryAttachment = seedUpload(FilePurpose.FEDERATION_INQUIRY, requester.getId());

        ClubRegistrationFixture.Builder othersLogo = ClubRegistrationFixture.college("공대밴드", 7);
        othersLogo.logoUrl = STUB_PREFIX + strangersLogo;
        submit(requester, othersLogo.toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("본인이 업로드한 이미지만 첨부할 수 있습니다."));

        ClubRegistrationFixture.Builder externalLogo = ClubRegistrationFixture.college("공대밴드", 7);
        externalLogo.logoUrl = "https://evil.example.com/logo.png";
        submit(requester, externalLogo.toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("로고는 두잉에 올린 동아리 로고 이미지만 쓸 수 있습니다."));

        ClubRegistrationFixture.Builder inquiryAsLogo = ClubRegistrationFixture.college("공대밴드", 7);
        inquiryAsLogo.logoUrl = STUB_PREFIX + ownInquiryAttachment;
        submit(requester, inquiryAsLogo.toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("로고는 두잉에 올린 동아리 로고 이미지만 쓸 수 있습니다."));

        assertThat(uploadedObjectRepository.findByStorageKey(strangersLogo).orElseThrow().getStatus())
                .isEqualTo(UploadedObjectStatus.PENDING);
        assertThat(uploadedObjectRepository.findByStorageKey(ownInquiryAttachment).orElseThrow().getStatus())
                .isEqualTo(UploadedObjectStatus.PENDING);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isZero();
    }

    @Test
    @DisplayName("로고 주소에 NUL 문자가 있으면 업로드 조회·저장 전에 500 이 아니라 400 이고 동아리는 만들어지지 않는다")
    void logoUrlWithNulIsBadRequest() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.logoUrl = STUB_PREFIX + FilePurpose.LOGO.directory() + "/" + UUID.randomUUID() + "\u0000.png";

        submit(requester, builder.toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("로고는 두잉에 올린 동아리 로고 이미지만 쓸 수 있습니다."));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isZero();
    }

    @Test
    @DisplayName("제출 트랜잭션은 접수 이벤트를 신청 id·동아리 id·이름과 함께 발행한다")
    void submissionPublishesSubmittedEvent() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));

        assertThat(applicationEvents.stream(ClubRegistrationSubmittedEvent.class))
                .singleElement()
                .satisfies(event -> {
                    assertThat(event.clubId()).isEqualTo(clubId);
                    assertThat(event.clubName()).isEqualTo("공대밴드");
                    assertThat(event.registrationId()).isNotNull();
                });
    }

    @Test
    @DisplayName("24시간 안에 5번 신청한 학생의 6번째 신청은 429 이고 동아리·신청 자료·알림 이벤트가 생기지 않는다")
    void sixthSubmissionWithinTwentyFourHoursIsTooManyRequests() {
        submitAndCancelFiveTimes(requester);
        int clubsBefore = jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class);

        Throwable thrown = catchThrowable(() -> clubRegistrationService.submit(
                ClubRegistrationFixture.college("여섯번째밴드", 7).toCommand(requester.getId())));
        submit(requester, ClubRegistrationFixture.college("일곱번째밴드", 7).toRequestBody())
                .statusCode(HttpStatus.TOO_MANY_REQUESTS.value())
                .body("ok", equalTo(false))
                .body("message", equalTo("동아리 등록 신청은 24시간 동안 5번까지 할 수 있습니다. 24시간 뒤에 다시 시도해 주세요."))
                .body("code", nullValue());

        assertThat(thrown).isInstanceOf(ClubRegistrationException.SubmissionLimitExceeded.class);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isEqualTo(clubsBefore);
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club_registration WHERE requester_user_id = ?",
                Integer.class, requester.getId())).isEqualTo(5);
        assertThat(applicationEvents.stream(ClubRegistrationSubmittedEvent.class)).hasSize(5);
        assertThat(applicationEvents.stream(ClubCreatedEvent.class)).hasSize(5);
    }

    @Test
    @DisplayName("24시간이 지난 신청은 횟수에 들지 않고, 다른 학생의 신청 횟수는 서로 영향을 주지 않는다")
    void submissionsOlderThanTwentyFourHoursAndOtherStudentsDoNotCount() {
        submitAndCancelFiveTimes(requester);
        Long oldestRegistrationId = jdbcTemplate.queryForObject(
                "SELECT MIN(id) FROM club_registration WHERE requester_user_id = ?", Long.class, requester.getId());
        jdbcTemplate.update("UPDATE club_registration SET created_at = ? WHERE id = ?",
                TimeMapper.systemNow(clock).minusHours(24).minusMinutes(1), oldestRegistrationId);
        User anotherStudent = userRepository.save(ClubRegistrationFixture.student("20261002"));

        submit(requester, ClubRegistrationFixture.college("여섯번째밴드", 7).toRequestBody())
                .statusCode(HttpStatus.CREATED.value());
        submit(anotherStudent, ClubRegistrationFixture.college("다른학생밴드", 7).toRequestBody())
                .statusCode(HttpStatus.CREATED.value());
    }

    private void submitAndCancelFiveTimes(User student) {
        for (int attempt = 1; attempt <= 5; attempt++) {
            clubRegistrationService.submit(
                    ClubRegistrationFixture.college("밴드" + attempt, 7).toCommand(student.getId()));
            clubRegistrationService.cancelMine(student.getId());
        }
    }

    private ValidatableResponse submit(User user, Map<String, Object> body) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer "
                        + jwtTokenProvider.createToken(user.getId(), user.getRole().name(), user.getTokenVersion()))
                .contentType(ContentType.JSON)
                .body(body)
                .when().post("/api/v1/club-registrations")
                .then();
    }

    private String seedUpload(FilePurpose purpose, Long uploaderId) {
        String storageKey = purpose.directory() + "/" + UUID.randomUUID() + ".png";
        uploadedObjectRepository.save(UploadedObject.pending(storageKey, purpose, uploaderId, Instant.now()));
        return storageKey;
    }
}
