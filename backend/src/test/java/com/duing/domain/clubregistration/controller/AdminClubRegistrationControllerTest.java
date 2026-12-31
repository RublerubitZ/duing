package com.duing.domain.clubregistration.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasKey;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.notNullValue;
import static org.hamcrest.Matchers.nullValue;
import static org.hamcrest.Matchers.startsWith;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.sql.Timestamp;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

/** 총동연 신청 자료 조회(스펙 §7-2). 신청은 실제 제출 API 로 만들어 BE-1 이 쓴 암호문을 이 API 가 읽는지까지 본다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
@ExtendWith(OutputCaptureExtension.class)
class AdminClubRegistrationControllerTest extends IntegrationTestBase {

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;

    private static final String VIEW_LOG_PREFIX = "club registration view: ";

    private User admin;
    private String adminToken;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        admin = userRepository.save(UserFixture.admin());
        adminToken = tokenOf(admin);
    }

    @Test
    @DisplayName("중앙 학생 신청의 신청 자료에는 복호화한 명단·임원·지도교수와 회칙, 모두 충족인 요건 점검이 실리고 캐시하지 않는다")
    void centralRegistrationShowsDecryptedDetailsAndMetChecks(CapturedOutput output) {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("자료조회중앙", requester.getStudentId(), 25).toRequestBody());

        ValidatableResponse response = getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                // 정확 일치 — containsString 은 Spring Security 기본 헤더만으로도 통과한다(MyClubRegistrationDetailControllerTest 와 같은 규약).
                .header(HttpHeaders.CACHE_CONTROL, "no-store")
                .body("data.registrationId", notNullValue())
                .body("data.clubId", equalTo(clubId.intValue()))
                .body("data.requester.id", equalTo(requester.getId().intValue()))
                .body("data.requester.name", equalTo(requester.getName()))
                .body("data.requester.studentId", equalTo(requester.getStudentId()))
                .body("data.centralClub", equalTo(true))
                .body("data.memberCount", equalTo(25))
                .body("data.minMembersRequired", equalTo(25))
                .body("data.members", hasSize(25))
                .body("data.members[0].studentId", equalTo(requester.getStudentId()))
                .body("data.members[0].officerRole", equalTo("LEADER"))
                .body("data.members[1].officerRole", equalTo("VICE_LEADER"))
                .body("data.members[2].officerRole", equalTo("TREASURER"))
                .body("data.members[3].name", equalTo("회원4"))
                .body("data.advisor.name", equalTo("김지도"))
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.purged", equalTo(false))
                .body("data.advisorConsentConfirmed", equalTo(true))
                .body("data.bylawsText", startsWith("제1조"))
                .body("data.bylawsCoversMembership", equalTo(true))
                .body("data.bylawsCoversOfficers", equalTo(true))
                .body("data.bylawsCoversFinance", equalTo(true))
                .body("data.requirementChecks.key", contains("MEMBERS", "OFFICERS", "ADVISOR", "BYLAWS"))
                .body("data.requirementChecks.result", contains("MET", "MET", "MET", "MET"))
                .body("data.consentedAt", notNullValue())
                .body("data.reviewedAt", nullValue())
                .body("data.purgedAt", nullValue())
                .body("data.purgeScheduledAt", nullValue());

        // 열람 로그는 한 줄 — 조회한 계정·동아리·신청 id 와 실었는지만 남고, 명단·지도교수·신청자 값은 남지 않는다.
        Number registrationId = response.extract().path("data.registrationId");
        assertThat(viewLogLines(output)).containsExactly(VIEW_LOG_PREFIX + "actorUserId=" + admin.getId()
                + ", clubId=" + clubId + ", registrationId=" + registrationId + ", detailsDisclosed=true");
        assertThat(output.getOut()).doesNotContain("회원4", "010-1000-0003", "20250003", "김지도", requester.getName());
        // 로그는 배포로 사라지므로 감사 행도 조회마다 남는다 — detail 은 신청 id 뿐이다.
        getRegistration(clubId).statusCode(HttpStatus.OK.value());
        assertThat(viewAuditRows(clubId)).hasSize(2).allSatisfy(row -> {
            assertThat(row.get("actor_user_id")).isEqualTo(admin.getId());
            assertThat(row.get("detail")).hasToString("{\"registrationId\": " + registrationId + "}");
        });
    }

    @Test
    @DisplayName("종교 명단 별도 동의 여부는 제출 당시 값으로 실린다 — 접수 뒤 종교 분과로 바꿔도 동의 없음 그대로다")
    void sensitiveConsentIsSubmittedValue() {
        User religionRequester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        ClubRegistrationFixture.Builder religion =
                ClubRegistrationFixture.central("자료조회종교", religionRequester.getStudentId(), 25);
        religion.division = "종교";
        religion.sensitiveConsent = true;
        Long religionClubId = submit(religionRequester, religion.toRequestBody());
        User academicRequester = userRepository.save(ClubRegistrationFixture.student("20260002"));
        Long academicClubId = submit(academicRequester,
                ClubRegistrationFixture.central("자료조회종교전환", academicRequester.getStudentId(), 25).toRequestBody());
        jdbcTemplate.update("UPDATE club SET division = '종교', category = 'RELIGION' WHERE id = ?", academicClubId);

        getRegistration(religionClubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.sensitiveConsent", equalTo(true));
        getRegistration(academicClubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.sensitiveConsent", equalTo(false));
    }

    @Test
    @DisplayName("단과대 학생 신청은 명단 없이 회원 수만 있고, 임원·지도교수·회칙 점검은 '선택'(NOT_REQUIRED)이다")
    void collegeRegistrationHasCountOnly() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.college("자료조회단과대", 12).toRequestBody());

        getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.centralClub", equalTo(false))
                .body("data.memberCount", equalTo(12))
                .body("data.minMembersRequired", equalTo(1))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue())
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.requirementChecks.result", contains("MET", "NOT_REQUIRED", "NOT_REQUIRED", "NOT_REQUIRED"));
    }

    @Test
    @DisplayName("단과대 학생 신청에 지도교수를 적었으면 명단 없이 지도교수만 실린다")
    void collegeRegistrationWithAdvisorShowsAdvisorOnly() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        ClubRegistrationFixture.Builder application = ClubRegistrationFixture.college("자료조회단과대지도", 12);
        application.advisor = new ClubRegistrationAdvisor("박지도", "경영학과");
        application.advisorConsentConfirmed = true;
        Long clubId = submit(requester, application.toRequestBody());

        getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.members", nullValue())
                .body("data.advisor.name", equalTo("박지도"))
                .body("data.advisor.department", equalTo("경영학과"))
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.purged", equalTo(false))
                .body("data.advisorConsentConfirmed", equalTo(true))
                .body("data.requirementChecks.result", contains("MET", "NOT_REQUIRED", "NOT_REQUIRED", "NOT_REQUIRED"))
                .body("data.purgeScheduledAt", nullValue());
    }

    @Test
    @DisplayName("중앙 신청의 암호문이 파기 표시 없이 비어 있으면(자료 손상) detailsUnavailable 이고 임원·지도교수 점검은 UNAVAILABLE 이다")
    void centralWithoutCiphertextOrPurgeMarkIsUnavailable() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("암호문빔", requester.getStudentId(), 25).toRequestBody());
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = NULL WHERE club_id = ?", clubId);

        getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.detailsUnavailable", equalTo(true))
                .body("data.purged", equalTo(false))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue())
                .body("data.requirementChecks.result", contains("MET", "UNAVAILABLE", "UNAVAILABLE", "MET"));
    }

    @Test
    @DisplayName("반려 뒤 파기된 신청을 재심사로 다시 승인해도 파기 예정 시각은 없다 — 새 심사 시각으로 미래 파기일을 보이지 않는다")
    void purgedThenReapprovedHasNoPurgeSchedule() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("파기뒤재승인", requester.getStudentId(), 25).toRequestBody());
        changeStatus(clubId, Map.of("status", "REJECTED", "rejectionReason", "회칙을 보완해 주세요"));
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = NULL, pii_purged_at = ? WHERE club_id = ?",
                Timestamp.valueOf(LocalDateTime.now()), clubId);
        changeStatus(clubId, "PENDING_APPROVAL");
        changeStatus(clubId, "ACTIVE");

        getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.reviewedAt", notNullValue())
                .body("data.purged", equalTo(true))
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.purgeScheduledAt", nullValue());
    }

    @Test
    @DisplayName("승인하면 심사 시각이 채워지고 파기 예정 시각은 심사 뒤 45일이 지난 첫 04:45(KST) 실행이다")
    void approvalFillsReviewedAtAndPurgeSchedule() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("자료조회승인", requester.getStudentId(), 25).toRequestBody());
        changeStatus(clubId, "ACTIVE");

        ValidatableResponse response = getRegistration(clubId).statusCode(HttpStatus.OK.value());

        Instant reviewedAt = Instant.parse(response.extract().path("data.reviewedAt"));
        Instant purgeScheduledAt = Instant.parse(response.extract().path("data.purgeScheduledAt"));
        assertThat(Duration.between(reviewedAt, purgeScheduledAt))
                .isGreaterThan(Duration.ofDays(45))
                .isLessThanOrEqualTo(Duration.ofDays(46));
        assertThat(purgeScheduledAt.atZone(ZoneId.of("Asia/Seoul")).toLocalTime()).isEqualTo(LocalTime.of(4, 45));
    }

    @Test
    @DisplayName("총동연이 중앙 지정을 해제해도 신청 자료의 중앙 여부와 요건 점검은 제출 당시(중앙) 기준이다")
    void requirementChecksUseSubmittedCentralFlag() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("자료조회중앙해제", requester.getStudentId(), 25).toRequestBody());
        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                    .body(Map.of("centralClub", false))
                .when()
                    .patch("/api/v1/admin/clubs/{clubId}/central-club", clubId)
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.centralClub", equalTo(true))
                .body("data.requirementChecks.result", contains("MET", "MET", "MET", "MET"));
    }

    @Test
    @DisplayName("명단 암호문이 다른 동아리 것으로 바뀌면(AAD 불일치) 500 이 아니라 200 과 detailsUnavailable 이 오고, 임원·지도교수 점검은 UNAVAILABLE·회원 수·회칙 점검은 그대로다")
    void swappedCiphertextIsUnavailableNotError() {
        User firstRequester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        User secondRequester = userRepository.save(ClubRegistrationFixture.student("20260002"));
        Long firstClubId = submit(firstRequester, ClubRegistrationFixture.central("암호문원본", firstRequester.getStudentId(), 25).toRequestBody());
        Long secondClubId = submit(secondRequester, ClubRegistrationFixture.central("암호문치환", secondRequester.getStudentId(), 25).toRequestBody());
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = "
                + "(SELECT encrypted_details FROM club_registration WHERE club_id = ?) WHERE club_id = ?",
                firstClubId, secondClubId);

        getRegistration(secondClubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.detailsUnavailable", equalTo(true))
                .body("data.purged", equalTo(false))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue())
                .body("data.bylawsText", startsWith("제1조"))
                .body("data.requirementChecks.result", contains("MET", "UNAVAILABLE", "UNAVAILABLE", "MET"));
    }

    @Test
    @DisplayName("깨진 명단 암호문도 200 과 detailsUnavailable 로 온다")
    void brokenCiphertextIsUnavailableNotError() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("암호문깨짐", requester.getStudentId(), 25).toRequestBody());
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = 'not-a-valid-token' WHERE club_id = ?", clubId);

        getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.detailsUnavailable", equalTo(true))
                .body("data.purged", equalTo(false))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue())
                .body("data.requirementChecks.result", contains("MET", "UNAVAILABLE", "UNAVAILABLE", "MET"));
    }

    @Test
    @DisplayName("파기된 신청 자료는 명단·지도교수 없이 purged 로 오고 임원·지도교수 점검은 PURGED, 회원 수·회칙 점검은 계속 계산된다")
    void purgedRegistrationShowsPurgedChecks(CapturedOutput output) {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("자료조회파기", requester.getStudentId(), 25).toRequestBody());
        changeStatus(clubId, "ACTIVE");
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = NULL, pii_purged_at = ? WHERE club_id = ?",
                Timestamp.valueOf(LocalDateTime.now()), clubId);

        getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.purged", equalTo(true))
                .body("data.purgedAt", notNullValue())
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue())
                .body("data.memberCount", equalTo(25))
                .body("data.bylawsText", startsWith("제1조"))
                .body("data.requirementChecks.result", contains("MET", "PURGED", "PURGED", "MET"))
                .body("data.purgeScheduledAt", nullValue());

        assertThat(viewLogLines(output)).singleElement().asString()
                .startsWith(VIEW_LOG_PREFIX + "actorUserId=" + admin.getId() + ", clubId=" + clubId + ", registrationId=")
                .endsWith(", detailsDisclosed=false");
        // 명단·지도교수를 싣지 않은 조회는 열람 기록을 남기지 않는다.
        assertThat(viewAuditRows(clubId)).isEmpty();
    }

    @Test
    @DisplayName("파기 표시만 있고 암호문이 남아 있어도 풀지 않고 purged 로 오며 임원·지도교수 점검은 PURGED 다")
    void purgeMarkWithRemainingCiphertextIsPurged() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("파기표시만", requester.getStudentId(), 25).toRequestBody());
        changeStatus(clubId, "ACTIVE");
        jdbcTemplate.update("UPDATE club_registration SET pii_purged_at = ? WHERE club_id = ?",
                Timestamp.valueOf(LocalDateTime.now()), clubId);

        getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.purged", equalTo(true))
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue())
                .body("data.requirementChecks.result", contains("MET", "PURGED", "PURGED", "MET"))
                .body("data.purgeScheduledAt", nullValue());
    }

    @Test
    @DisplayName("반려된 신청도 심사 시각이 채워지고 파기 예정 시각은 심사 시각 뒤다")
    void rejectionFillsReviewedAtAndPurgeSchedule() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("자료조회반려", requester.getStudentId(), 25).toRequestBody());
        changeStatus(clubId, Map.of("status", "REJECTED", "rejectionReason", "회칙을 보완해 주세요"));

        ValidatableResponse response = getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.purged", equalTo(false))
                .body("data.reviewedAt", notNullValue())
                .body("data.purgeScheduledAt", notNullValue());

        Instant reviewedAt = Instant.parse(response.extract().path("data.reviewedAt"));
        Instant purgeScheduledAt = Instant.parse(response.extract().path("data.purgeScheduledAt"));
        assertThat(purgeScheduledAt).isAfter(reviewedAt);
    }

    @Test
    @DisplayName("총동연이 직접 만든(학생 신청이 아닌) 동아리는 404 가 아니라 200 과 data null 이다 — 상세를 열 때마다 경고 로그가 쌓이지 않는다")
    void adminCreatedClubReturnsNullData(CapturedOutput output) {
        Club club = clubRepository.save(ClubFixture.academic("총동연생성자료없음"));

        getRegistration(club.getId())
                .statusCode(HttpStatus.OK.value())
                .body("ok", equalTo(true))
                .body("$", hasKey("data"))
                .body("data", nullValue());

        // 학생 신청이 아니면 내준 신청 자료가 없어 열람 로그도 없다.
        assertThat(viewLogLines(output)).isEmpty();
    }

    @Test
    @DisplayName("삭제(신청 취소·폐쇄)된 동아리의 신청 자료는 동아리 없음 404 다")
    void deletedClubIsNotFound(CapturedOutput output) {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.college("자료조회삭제", 12).toRequestBody());
        jdbcTemplate.update("UPDATE club SET deleted_at = NOW() WHERE id = ?", clubId);

        getRegistration(clubId)
                .statusCode(HttpStatus.NOT_FOUND.value())
                .body("message", equalTo("동아리를 찾을 수 없습니다."));

        // 내준 신청 자료가 없으니 열람 로그도 없다.
        assertThat(viewLogLines(output)).isEmpty();
    }

    @Test
    @DisplayName("없는 동아리의 신청 자료는 동아리 없음 404 다")
    void unknownClubIsNotFound() {
        getRegistration(999_999L)
                .statusCode(HttpStatus.NOT_FOUND.value())
                .body("message", equalTo("동아리를 찾을 수 없습니다."));
    }

    @Test
    @DisplayName("학생 계정은 자기 신청이어도 총동연 신청 자료를 볼 수 없다(403)")
    void studentIsForbidden() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.college("자료조회학생", 12).toRequestBody());

        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOf(requester))
                .when()
                    .get("/api/v1/admin/clubs/{clubId}/registration", clubId)
                .then()
                    .statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("로그인하지 않으면 401 이다")
    void anonymousIsUnauthorized() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.college("자료조회익명", 12).toRequestBody());

        RestAssured.given()
                .when()
                    .get("/api/v1/admin/clubs/{clubId}/registration", clubId)
                .then()
                    .statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    @Test
    @DisplayName("신청과 무관한 학생·다른 동아리 회장·승인된 동아리의 회장이 된 신청자 본인 모두 403 이다")
    void nonAdminsAreForbidden() {
        User otherLeader = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long otherClubId = submit(otherLeader, ClubRegistrationFixture.college("자료조회다른동아리", 12).toRequestBody());
        changeStatus(otherClubId, "ACTIVE");
        User requester = userRepository.save(ClubRegistrationFixture.student("20260002"));
        Long clubId = submit(requester, ClubRegistrationFixture.central("자료조회권한", requester.getStudentId(), 25).toRequestBody());
        User bystander = userRepository.save(ClubRegistrationFixture.student("20260003"));

        assertForbidden(bystander, clubId);
        assertForbidden(otherLeader, clubId);
        assertForbidden(otherLeader, otherClubId);
    }

    @Test
    @DisplayName("신청자가 탈퇴한 승인 동아리도 신청 자료가 200 으로 오고 신청자만 null 이다")
    void requesterWithdrawnStillReturnsRegistration() {
        User requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
        Long clubId = submit(requester, ClubRegistrationFixture.college("자료조회탈퇴", 12).toRequestBody());
        changeStatus(clubId, "ACTIVE");
        jdbcTemplate.update("UPDATE users SET deleted_at = NOW() WHERE id = ?", requester.getId());

        getRegistration(clubId)
                .statusCode(HttpStatus.OK.value())
                .body("data.requester", nullValue())
                .body("data.memberCount", equalTo(12));
    }

    private List<Map<String, Object>> viewAuditRows(Long clubId) {
        return jdbcTemplate.queryForList("SELECT actor_user_id, detail::text AS detail FROM club_audit_event"
                + " WHERE club_id = ? AND event_type = 'CLUB_REGISTRATION_VIEWED' ORDER BY id", clubId);
    }

    /** 이 테스트가 만든 열람 로그 줄 — 로그 접두(시각·스레드)는 떼고 메시지만 남긴다. */
    private List<String> viewLogLines(CapturedOutput output) {
        return output.getOut().lines()
                .filter(line -> line.contains(VIEW_LOG_PREFIX))
                .map(line -> line.substring(line.indexOf(VIEW_LOG_PREFIX)))
                .toList();
    }

    private ValidatableResponse getRegistration(Long clubId) {
        return RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when()
                    .get("/api/v1/admin/clubs/{clubId}/registration", clubId)
                .then();
    }

    private void assertForbidden(User user, Long clubId) {
        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOf(user))
                .when()
                    .get("/api/v1/admin/clubs/{clubId}/registration", clubId)
                .then()
                    .statusCode(HttpStatus.FORBIDDEN.value());
    }

    private void changeStatus(Long clubId, String status) {
        changeStatus(clubId, Map.of("status", status));
    }

    private void changeStatus(Long clubId, Map<String, ?> body) {
        RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                    .body(body)
                .when()
                    .patch("/api/v1/admin/clubs/{clubId}/status", clubId)
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());
    }

    private Long submit(User requester, Map<String, Object> body) {
        Number clubId = RestAssured.given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOf(requester))
                    .contentType(ContentType.JSON)
                    .body(body)
                .when()
                    .post("/api/v1/club-registrations")
                .then()
                    .statusCode(HttpStatus.CREATED.value())
                    .extract().path("data.clubId");
        return clubId.longValue();
    }

    private String tokenOf(User user) {
        return jwtTokenProvider.createToken(user.getId(), user.getRole().name());
    }
}
