package com.duing.domain.clubregistration.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.nullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.clubregistration.service.ClubRegistrationDetailsReader;
import com.duing.domain.clubregistration.service.ClubRegistrationService;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationAdvisor;
import com.duing.domain.clubregistration.service.dto.ClubRegistrationDetails;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import com.duing.global.crypto.ClubRegistrationCipher;
import io.restassured.RestAssured;
import io.restassured.path.json.JsonPath;
import io.restassured.response.ValidatableResponse;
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

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MyClubRegistrationDetailControllerTest extends IntegrationTestBase {

    private static final String REQUESTER_STUDENT_ID = "20261001";

    @LocalServerPort int port;
    @Autowired UserRepository userRepository;
    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubRegistrationCipher clubRegistrationCipher;
    @Autowired ClubRegistrationRepository clubRegistrationRepository;
    @Autowired ClubRegistrationDetailsReader clubRegistrationDetailsReader;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;

    private User requester;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        requester = userRepository.save(ClubRegistrationFixture.student(REQUESTER_STUDENT_ID));
    }

    @Test
    @DisplayName("신청한 적이 없으면 200 과 null 을 받는다")
    void noRegistrationIsNull() {
        getDetails().statusCode(HttpStatus.OK.value()).body("data", nullValue());
    }

    @Test
    @DisplayName("중앙동아리 신청 상세는 동아리 기본 정보·복호화한 명단·지도교수·체크 결과·회칙을 모두 돌려준다")
    void centralDetailIncludesDecryptedRoster() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toCommand(requester.getId()));

        JsonPath body = getDetails().statusCode(HttpStatus.OK.value()).extract().jsonPath();

        assertThat(body.getLong("data.clubId")).isEqualTo(clubId);
        assertThat(body.getString("data.status")).isEqualTo("PENDING_APPROVAL");
        assertThat(body.getString("data.category")).isEqualTo("ACADEMIC");
        assertThat(body.getString("data.division")).isEqualTo("학술");
        assertThat(body.getString("data.tagline")).isEqualTo("함께 코딩해요");
        assertThat(body.getString("data.description")).isEqualTo("매주 모여 프로젝트를 합니다.\n누구나 환영합니다.");
        assertThat(body.getInt("data.memberCount")).isEqualTo(25);
        assertThat(body.getInt("data.minMembersRequired")).isEqualTo(25);
        assertThat(body.getList("data.members")).hasSize(25);
        assertThat(body.getString("data.members[0].studentId")).isEqualTo(REQUESTER_STUDENT_ID);
        assertThat(body.getString("data.members[0].officerRole")).isEqualTo("LEADER");
        assertThat(body.getString("data.members[1].phone")).isEqualTo("010-1000-0001");
        assertThat(body.getString("data.members[3].officerRole")).isNull();
        assertThat(body.getString("data.advisor.name")).isEqualTo("김지도");
        assertThat(body.getString("data.advisor.department")).isEqualTo("컴퓨터공학과");
        assertThat(body.getBoolean("data.detailsUnavailable")).isFalse();
        assertThat(body.getBoolean("data.purged")).isFalse();
        assertThat(body.getBoolean("data.advisorConsentConfirmed")).isTrue();
        assertThat(body.getString("data.bylawsText")).startsWith("제1조");
        assertThat(body.getBoolean("data.bylawsCoversMembership")).isTrue();
        assertThat(body.getBoolean("data.bylawsCoversOfficers")).isTrue();
        assertThat(body.getBoolean("data.bylawsCoversFinance")).isTrue();
    }

    @Test
    @DisplayName("제출이 저장한 신청 자료 JSON 을 같은 모양으로 읽어 제출한 명단·지도교수와 똑같이 돌려받는다")
    void storedDetailsRoundTripToSubmittedValues() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25);
        Long clubId = clubRegistrationService.submit(builder.toCommand(requester.getId()));

        assertThat(clubRegistrationDetailsReader.read(clubRegistrationRepository.findByClubId(clubId).orElseThrow()))
                .isEqualTo(new ClubRegistrationDetails(builder.members, builder.advisor));
    }

    @Test
    @DisplayName("단과대 신청 상세는 명단이 null 이고, 지도교수를 적지 않았으면 지도교수도 null 이다")
    void collegeDetailHasNoRoster() {
        clubRegistrationService.submit(ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));

        getDetails()
                .body("data.centralClub", equalTo(false))
                .body("data.college", equalTo("IT_ENGINEERING"))
                .body("data.department", equalTo("컴퓨터공학과"))
                .body("data.memberCount", equalTo(7))
                .body("data.minMembersRequired", equalTo(1))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue())
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.purged", equalTo(false));
    }

    @Test
    @DisplayName("단과대 신청에 지도교수를 적었으면 명단 없이 지도교수만 돌려준다")
    void collegeDetailWithAdvisor() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.advisor = new ClubRegistrationAdvisor("김지도", "컴퓨터공학과");
        builder.advisorConsentConfirmed = true;
        clubRegistrationService.submit(builder.toCommand(requester.getId()));

        getDetails()
                .body("data.members", nullValue())
                .body("data.advisor.name", equalTo("김지도"))
                .body("data.advisorConsentConfirmed", equalTo(true));
    }

    @Test
    @DisplayName("다른 동아리의 암호문을 옮겨 붙이면(AAD 치환) 풀지 못해 200 과 detailsUnavailable 로 안내한다")
    void swappedCiphertextIsUnavailable() {
        User otherStudent = userRepository.save(ClubRegistrationFixture.student("20261002"));
        Long otherClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("다른동아리", "20261002", 25).toCommand(otherStudent.getId()));
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toCommand(requester.getId()));
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = "
                + "(SELECT encrypted_details FROM club_registration WHERE club_id = ?) WHERE club_id = ?",
                otherClubId, clubId);

        getDetails().statusCode(HttpStatus.OK.value())
                .body("data.detailsUnavailable", equalTo(true))
                .body("data.purged", equalTo(false))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue())
                .body("data.memberCount", equalTo(25));
    }

    @Test
    @DisplayName("암호문 안의 임원 표시가 이 버전이 모르는 값이면 500 이 아니라 detailsUnavailable 로 안내한다")
    void unknownOfficerRoleInCiphertextIsUnavailable() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toCommand(requester.getId()));
        replaceDetailsJson(clubId, """
                {"members":[{"name":"회원1","studentId":"20261001","department":"컴퓨터공학과",\
                "phone":"010-1000-0000","officerRole":"PRESIDENT"}],\
                "advisor":{"name":"김지도","department":"컴퓨터공학과"}}""");

        getDetails().statusCode(HttpStatus.OK.value())
                .body("data.detailsUnavailable", equalTo(true))
                .body("data.members", nullValue());
    }

    @Test
    @DisplayName("암호문 JSON 에 이 버전이 모르는 키가 더 있어도 무시하고 명단을 돌려준다")
    void unknownJsonKeysAreIgnored() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toCommand(requester.getId()));
        replaceDetailsJson(clubId, """
                {"schemaVersion":2,"members":[{"name":"회원1","studentId":"20261001","department":"컴퓨터공학과",\
                "phone":"010-1000-0000","officerRole":"LEADER","email":"member@example.com"}],\
                "advisor":{"name":"김지도","department":"컴퓨터공학과","office":"공학관 301"}}""");

        getDetails().statusCode(HttpStatus.OK.value())
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.members[0].name", equalTo("회원1"))
                .body("data.members[0].officerRole", equalTo("LEADER"))
                .body("data.advisor.name", equalTo("김지도"));
    }

    @Test
    @DisplayName("명단이 파기됐으면 purged 로 알리고 회원 수는 그대로 보여 준다")
    void purgedDetailsAreReported() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toCommand(requester.getId()));
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = NULL, pii_purged_at = NOW() "
                + "WHERE club_id = ?", clubId);

        getDetails().statusCode(HttpStatus.OK.value())
                .body("data.purged", equalTo(true))
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue())
                .body("data.memberCount", equalTo(25));
    }

    @Test
    @DisplayName("중앙 신청의 암호문이 파기 표시 없이 비어 있으면 '자료 없음'이 아니라 detailsUnavailable 로 안내한다")
    void centralWithoutCiphertextOrPurgeMarkIsUnavailable() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toCommand(requester.getId()));
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = NULL WHERE club_id = ?", clubId);

        getDetails().statusCode(HttpStatus.OK.value())
                .body("data.detailsUnavailable", equalTo(true))
                .body("data.purged", equalTo(false))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue());
    }

    @Test
    @DisplayName("파기 표시가 있으면 암호문이 남아 있어도 명단·지도교수를 돌려주지 않는다")
    void purgedFlagWithRemainingCiphertextHidesDetails() {
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toCommand(requester.getId()));
        jdbcTemplate.update("UPDATE club_registration SET pii_purged_at = NOW() WHERE club_id = ?", clubId);

        getDetails().statusCode(HttpStatus.OK.value())
                .body("data.purged", equalTo(true))
                .body("data.detailsUnavailable", equalTo(false))
                .body("data.members", nullValue())
                .body("data.advisor", nullValue());
    }

    @Test
    @DisplayName("명단이 든 상세 응답은 캐시에 남기지 않는다(no-store)")
    void detailsResponseIsNotCached() {
        clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toCommand(requester.getId()));

        // 정확 일치로 단언한다 — containsString("no-store") 는 Spring Security 기본 헤더만으로도 통과해
        // 컨트롤러의 .cacheControl(noStore()) 가 사라져도 GREEN 이 된다(ClubMemberPhoneControllerTest 와 같은 규약).
        getDetails().statusCode(HttpStatus.OK.value())
                .header(HttpHeaders.CACHE_CONTROL, "no-store");
    }

    @Test
    @DisplayName("다른 학생만 신청했으면 내 상세는 200 과 null 이다")
    void otherStudentsRegistrationIsNotVisible() {
        User otherStudent = userRepository.save(ClubRegistrationFixture.student("20261002"));
        clubRegistrationService.submit(
                ClubRegistrationFixture.central("다른동아리", "20261002", 25).toCommand(otherStudent.getId()));

        getDetails().statusCode(HttpStatus.OK.value()).body("data", nullValue());
    }

    @Test
    @DisplayName("두 학생이 모두 신청했으면 내 동아리·내 명단만 돌려준다")
    void returnsOnlyOwnRegistrationWhenBothSubmitted() {
        User otherStudent = userRepository.save(ClubRegistrationFixture.student("20261002"));
        clubRegistrationService.submit(
                ClubRegistrationFixture.central("다른동아리", "20261002", 25).toCommand(otherStudent.getId()));
        Long clubId = clubRegistrationService.submit(
                ClubRegistrationFixture.central("두잉개발회", REQUESTER_STUDENT_ID, 25).toCommand(requester.getId()));

        JsonPath body = getDetails().statusCode(HttpStatus.OK.value()).extract().jsonPath();

        assertThat(body.getLong("data.clubId")).isEqualTo(clubId);
        assertThat(body.getList("data.members.studentId", String.class))
                .contains(REQUESTER_STUDENT_ID).doesNotContain("20261002");
    }

    @Test
    @DisplayName("로그인하지 않으면 401 이다")
    void anonymousIsUnauthorized() {
        RestAssured.given().when().get("/api/v1/me/club-registration/details")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    private void replaceDetailsJson(Long clubId, String detailsJson) {
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = ? WHERE club_id = ?",
                clubRegistrationCipher.encrypt(detailsJson, clubId), clubId);
    }

    private ValidatableResponse getDetails() {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtTokenProvider.createToken(
                        requester.getId(), requester.getRole().name(), requester.getTokenVersion()))
                .when().get("/api/v1/me/club-registration/details")
                .then();
    }
}
