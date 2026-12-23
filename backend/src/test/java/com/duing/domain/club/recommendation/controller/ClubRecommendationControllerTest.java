package com.duing.domain.club.recommendation.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.nullValue;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.willAnswer;
import static org.mockito.BDDMockito.willReturn;
import static org.mockito.BDDMockito.willThrow;
import static org.mockito.Mockito.atLeastOnce;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import com.duing.common.FixedClockConfig;
import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.recruitment.entity.ApplicationMode;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.ai.AiCallException;
import com.duing.global.ai.AiDailyQuota;
import com.duing.global.ai.AiFeature;
import com.duing.global.ai.AiTextClient;
import com.duing.global.auth.JwtTokenProvider;
import com.fasterxml.jackson.core.JsonProcessingException;
import com.fasterxml.jackson.databind.JsonNode;
import com.fasterxml.jackson.databind.ObjectMapper;
import com.zaxxer.hikari.HikariDataSource;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CopyOnWriteArrayList;
import javax.sql.DataSource;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.mockito.ArgumentCaptor;
import org.mockito.stubbing.Answer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/** AI 동아리 추천 — 후보·모집 상태·횟수·오류 응답을 HTTP 로 확인한다. 모델 자리는 스텁이고, 스텁은 받은 목록의 앞쪽을 고른다. */
@Import({TestcontainersConfiguration.class, FixedClockConfig.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ClubRecommendationControllerTest extends IntegrationTestBase {

    private static final String RECOMMENDATION_PATH = "/api/v1/clubs/ai-recommendations";
    private static final Map<String, Object> WISH = Map.of("wish", "밤에 별 보러 가고 싶어요");
    private static final LocalDate TODAY = FixedClockConfig.TODAY;

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired RecruitmentRepository recruitmentRepository;
    @Autowired ApplicationRepository applicationRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired DataSource dataSource;
    @Autowired ObjectMapper objectMapper;
    @Autowired AiDailyQuota aiDailyQuota;
    @MockitoSpyBean AiTextClient aiTextClient;

    private User student;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        student = userRepository.save(User.create("20269876", "한별이", "hash", UserRole.STUDENT, Grade.FRESHMAN,
                College.EDUCATION, "국어교육과", "010-2222-3333", LocalDateTime.now()));
    }

    @Test
    @DisplayName("모집 중에서 고른 곳이 먼저 오고, 동아리 요약·근거 문장·남은 횟수를 받는다")
    void returnsOpenClubsFirst() {
        saveClub("글밭", ClubCategory.HOBBY, "글을 써요");
        Club openClub = saveClub("별무리", ClubCategory.ACADEMIC, "별을 봐요");
        saveRecruitment(openClub, TargetRole.MEMBER);

        recommend(WISH).statusCode(HttpStatus.OK.value())
                .body("data.recommendations.club.name", contains("별무리", "글밭"))
                .body("data.recommendations[0].club.id", equalTo(openClub.getId().intValue()))
                .body("data.recommendations[0].club.activeRecruitment.displayStatus", equalTo("OPEN"))
                .body("data.recommendations[0].quote", containsString("별을 봐요"))
                .body("data.recommendations[1].club.activeRecruitment", nullValue())
                .body("data.remainingToday", equalTo(2));
    }

    @Test
    @DisplayName("내가 속한 곳·운영하지 않는 곳·다른 학과만 받는 곳은 후보에 넣지 않는다")
    void excludesUnavailableClubs() {
        clubMemberRepository.save(ClubMember.asMember(saveClub("내동아리", ClubCategory.HOBBY, "취미"), student));
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?",
                saveClub("쉬는동아리", ClubCategory.HOBBY, "취미").getId());
        saveDepartmentClub("맘쏙애", "간호학과", "간호학과 학생들이 모여요");
        saveDepartmentClub("글바다", "국어교육과", "국어교육과 학생들이 모여요");
        saveClub("누구나", ClubCategory.HOBBY, "누구나 와요");

        recommend(WISH).statusCode(HttpStatus.OK.value());

        assertThat(namesIn(sentRequest(), "closed")).containsExactlyInAnyOrder("글바다", "누구나");
    }

    @Test
    @DisplayName("카드로 찾으면 종교와 피하고 싶은 분류를 빼고, 직접 적으면 종교도 후보에 넣는다")
    void excludesCategoriesForCards() {
        saveClub("믿음", ClubCategory.RELIGION, "함께 기도해요");
        saveClub("축구단", ClubCategory.SPORTS, "축구해요");
        saveClub("나눔", ClubCategory.VOLUNTEER, "봉사해요");
        saveClub("책방", ClubCategory.HOBBY, "책을 읽어요");

        recommend(choices(Map.of("interests", List.of("BOOK_DISCUSSION"), "avoids", List.of("SPORTS", "VOLUNTEER"))))
                .statusCode(HttpStatus.OK.value());
        JsonNode cardRequest = sentRequest();
        assertThat(namesIn(cardRequest, "closed")).containsExactly("책방");
        assertThat(cardRequest.path("student").asText()).endsWith("피하고 싶은 것: 운동, 봉사");

        recommend(WISH).statusCode(HttpStatus.OK.value());
        assertThat(namesIn(sentRequest(), "closed")).containsExactlyInAnyOrder("믿음", "축구단", "나눔", "책방");
    }

    @Test
    @DisplayName("운영진만 뽑는 곳은 모집 안 함으로 보내고 응답의 모집도 비우며, 이미 지원한 모집의 동아리는 뺀다")
    void treatsOfficerAndAppliedRecruitments() {
        saveRecruitment(saveClub("운영진모집", ClubCategory.HOBBY, "취미"), TargetRole.OFFICER);
        Recruitment applied = saveRecruitment(saveClub("지원한곳", ClubCategory.HOBBY, "취미"), TargetRole.MEMBER);
        applicationRepository.save(Application.submit(applied, student, List.of()));

        recommend(WISH).statusCode(HttpStatus.OK.value())
                .body("data.recommendations.club.name", contains("운영진모집"))
                .body("data.recommendations[0].club.activeRecruitment", nullValue());

        assertThat(namesIn(sentRequest(), "open")).isEmpty();
    }

    @Test
    @DisplayName("동아리 목록을 만든 뒤에 마감한 곳은 다음 추천에서 모집 안 함으로 간다")
    void readsRecruitmentStatusEveryTime() {
        Recruitment recruitment = saveRecruitment(saveClub("별무리", ClubCategory.HOBBY, "별"), TargetRole.MEMBER);
        recommend(WISH).statusCode(HttpStatus.OK.value());
        assertThat(namesIn(sentRequest(), "open")).containsExactly("별무리");

        closeRecruitment(recruitment);

        recommend(WISH).statusCode(HttpStatus.OK.value())
                .body("data.recommendations[0].club.activeRecruitment.displayStatus", equalTo("CLOSED"));
        assertThat(namesIn(sentRequest(), "closed")).containsExactly("별무리");
        // 글이 여럿인 호출이 목록 만들기다. 적은 글은 하나씩 보낸다.
        verify(aiTextClient, times(1)).embed(eq(AiFeature.CLUB_RECOMMENDATION), argThat(texts -> texts.size() > 1), any());
    }

    @Test
    @DisplayName("고르는 사이에 운영을 멈춘 곳은 빼고, 마감한 곳은 지금 상태로 답한다")
    void answersWithCurrentState() {
        Club stoppedClub = saveClub("멈춘곳", ClubCategory.HOBBY, "취미");
        Recruitment recruitment = saveRecruitment(saveClub("별무리", ClubCategory.HOBBY, "별"), TargetRole.MEMBER);
        willAnswer(invocation -> {
            jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", stoppedClub.getId());
            closeRecruitment(recruitment);
            return invocation.callRealMethod();
        }).given(aiTextClient).complete(any(), anyString(), anyString(), any());

        recommend(WISH).statusCode(HttpStatus.OK.value())
                .body("data.recommendations.club.name", contains("별무리"))
                .body("data.recommendations[0].club.activeRecruitment.displayStatus", equalTo("CLOSED"));
    }

    @Test
    @DisplayName("학생의 이름·학번·학과·전화번호와 글에 적은 연락처·학번은 밖으로 나가지 않는다")
    void sendsNoPersonalInformation() {
        saveClub("별무리", ClubCategory.HOBBY, "별을 봐요");

        recommend(Map.of("wish", "20269876 별 보기 010-2222-3333 @hanbyul")).statusCode(HttpStatus.OK.value());

        ArgumentCaptor<List<String>> embeddedTexts = ArgumentCaptor.captor();
        verify(aiTextClient, atLeastOnce()).embed(any(), embeddedTexts.capture(), any());
        assertThat(sentRequest().toString() + embeddedTexts.getAllValues()).contains("별 보기")
                .doesNotContain("한별이", "20269876", "국어교육과", "2222", "hanbyul");
    }

    @Test
    @DisplayName("동아리 목록을 만들고 문장을 견주고 고르는 동안 모두 DB 연결을 쥐지 않는다")
    void doesNotHoldDatabaseConnectionDuringCalls() {
        saveClub("별무리", ClubCategory.HOBBY, "별을 봐요");
        // 목록은 다른 스레드에서 만들어 스레드별 트랜잭션 상태로는 보이지 않는다 — 커넥션 풀에서 센다.
        List<Integer> activeConnections = new CopyOnWriteArrayList<>();
        Answer<Object> countingConnections = invocation -> {
            activeConnections.add(dataSource.unwrap(HikariDataSource.class).getHikariPoolMXBean().getActiveConnections());
            return invocation.callRealMethod();
        };
        willAnswer(countingConnections).given(aiTextClient).embed(any(), anyList(), any());
        willAnswer(countingConnections).given(aiTextClient).complete(any(), anyString(), anyString(), any());

        recommend(WISH).statusCode(HttpStatus.OK.value());

        assertThat(activeConnections).containsExactly(0, 0, 0);
    }

    @Test
    @DisplayName("한 사람이 하루 3번까지 쓰고 4번째는 429 다. 다른 사람과 모집 초안의 횟수는 줄지 않는다")
    void limitsPerUser() {
        saveClub("별무리", ClubCategory.HOBBY, "별을 봐요");
        for (int remaining = 2; remaining >= 0; remaining--) {
            recommend(WISH).statusCode(HttpStatus.OK.value()).body("data.remainingToday", equalTo(remaining));
        }

        recommend(WISH).statusCode(HttpStatus.TOO_MANY_REQUESTS.value())
                .body("code", equalTo("AI_RECOMMENDATION_USER_LIMIT"))
                .body("message", equalTo("오늘은 모두 썼습니다. 다음 오전 9시에 다시 채워집니다."));
        verify(aiTextClient, times(3)).complete(any(), anyString(), anyString(), any());
        student = userRepository.save(UserFixture.unique());
        recommend(WISH).statusCode(HttpStatus.OK.value()).body("data.remainingToday", equalTo(2));
        assertThat(aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, student.getId()).remaining()).isEqualTo(2);
    }

    @Test
    @DisplayName("꺼져 있거나 고르기 전에 실패했거나 실행되지 않은 요청은 세지 않고, 시간이 넘었거나 쓸 수 없는 결과를 받은 요청은 센다")
    void countsOnlyExecutedPicks() {
        saveClub("별무리", ClubCategory.HOBBY, "별을 봐요");
        willReturn(false).given(aiTextClient).isEnabled();
        recommend(WISH).statusCode(HttpStatus.SERVICE_UNAVAILABLE.value())
                .body("code", equalTo("AI_RECOMMENDATION_DISABLED"));
        willReturn(true).given(aiTextClient).isEnabled();

        willThrow(new AiCallException(AiCallException.Reason.FAILED)).given(aiTextClient).embed(any(), anyList(), any());
        recommend(WISH).statusCode(HttpStatus.BAD_GATEWAY.value()).body("code", equalTo("AI_RECOMMENDATION_FAILED"));
        willAnswer(invocation -> invocation.callRealMethod()).given(aiTextClient).embed(any(), anyList(), any());

        willThrow(new AiCallException(AiCallException.Reason.NOT_EXECUTED))
                .given(aiTextClient).complete(any(), anyString(), anyString(), any());
        recommend(WISH).statusCode(HttpStatus.BAD_GATEWAY.value()).body("code", equalTo("AI_RECOMMENDATION_FAILED"));

        willThrow(new AiCallException(AiCallException.Reason.FAILED))
                .given(aiTextClient).complete(any(), anyString(), anyString(), any());
        recommend(WISH).statusCode(HttpStatus.BAD_GATEWAY.value()).body("code", equalTo("AI_RECOMMENDATION_FAILED"));

        willReturn("{\"open\":[{\"no\":1").given(aiTextClient).complete(any(), anyString(), anyString(), any());
        recommend(WISH).statusCode(HttpStatus.BAD_GATEWAY.value()).body("code", equalTo("AI_RECOMMENDATION_FAILED"));

        willReturn("{\"open\":[],\"closed\":[]}").given(aiTextClient).complete(any(), anyString(), anyString(), any());
        recommend(WISH).statusCode(HttpStatus.OK.value())
                .body("data.recommendations", hasSize(0))
                .body("data.remainingToday", equalTo(0));
    }

    @Test
    @DisplayName("무료 할당이 바닥나면 503 이고, 초기화가 늦어질 수 있음을 함께 알린다")
    void quotaExhaustedIsServiceUnavailable() {
        saveClub("별무리", ClubCategory.HOBBY, "별을 봐요");
        willThrow(new AiCallException(AiCallException.Reason.TOTAL_LIMIT))
                .given(aiTextClient).complete(any(), anyString(), anyString(), any());

        recommend(WISH).statusCode(HttpStatus.SERVICE_UNAVAILABLE.value())
                .body("code", equalTo("AI_RECOMMENDATION_QUOTA_EXHAUSTED"))
                .body("message", equalTo("준비된 AI 추천이 모두 쓰였습니다. 매일 오전 9시에 다시 채워지지만 늦어질 수 있습니다."));
    }

    @Test
    @DisplayName("후보가 한 곳도 없으면 모델을 부르지 않고 빈 결과를 주며 횟수를 쓰지 않는다")
    void noCandidateCostsNothing() {
        saveClub("믿음", ClubCategory.RELIGION, "함께 기도해요");

        recommend(choices(Map.of("interests", List.of("SPORTS")))).statusCode(HttpStatus.OK.value())
                .body("data.recommendations", hasSize(0))
                .body("data.remainingToday", equalTo(3));

        verify(aiTextClient, never()).complete(any(), anyString(), anyString(), any());
        recommend(WISH).statusCode(HttpStatus.OK.value()).body("data.remainingToday", equalTo(2));
    }

    @Test
    @DisplayName("로그인하지 않으면 401 이다")
    void requiresLogin() {
        RestAssured.given().contentType(ContentType.JSON).body(WISH)
                .when().post(RECOMMENDATION_PATH)
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{}",
            "{\"wish\":\"별\",\"choices\":{\"interests\":[\"SPORTS\"]}}",
            "{\"wish\":\"   \"}",
            "{\"choices\":{}}",
            "{\"choices\":{\"interests\":[]}}",
            "{\"choices\":{\"interests\":[null]}}",
            "{\"choices\":{\"interests\":[\"SPORTS\",\"SPORTS\"]}}",
            "{\"choices\":{\"interests\":[\"SPORTS\",\"VOLUNTEER\",\"MUSIC_DANCE\",\"ART_MEDIA\"]}}",
            "{\"choices\":{\"interests\":[\"RELIGION\"]}}",
            "{\"choices\":{\"interests\":[\"SPORTS\"],\"goal\":\"BOTH\"}}",
            "{\"choices\":{\"interests\":[\"SPORTS\"],\"avoids\":[\"SPORTS\"]}}",
            "{\"choices\":{\"interests\":[\"SPORTS\"],\"avoids\":[\"MUSIC_DANCE\"]}}",
            "{\"choices\":{\"interests\":[\"SPORTS\"],\"avoids\":[null]}}",
    })
    @DisplayName("둘 다 보내거나 둘 다 없거나 값이 틀리면 400 이고 모델을 부르지 않는다")
    void invalidRequestIsBadRequest(String requestBody) {
        recommend(requestBody).statusCode(HttpStatus.BAD_REQUEST.value());

        verify(aiTextClient, never()).embed(any(), anyList(), any());
    }

    @Test
    @DisplayName("적은 글은 앞뒤 공백을 빼고 50자까지이고, 연락처를 지운 뒤 두 글자가 안 되면 400 이다")
    void limitsWishLength() {
        saveClub("별무리", ClubCategory.HOBBY, "별을 봐요");

        recommend(Map.of("wish", "가".repeat(51))).statusCode(HttpStatus.BAD_REQUEST.value());
        recommend(Map.of("wish", "010-1234-5678 요")).statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", equalTo("AI_RECOMMENDATION_WISH_TOO_SHORT"));
        recommend(Map.of("wish", "  " + "가".repeat(50) + "  ")).statusCode(HttpStatus.OK.value())
                .body("data.remainingToday", equalTo(2));
    }

    @Test
    @DisplayName("종교를 드러낼 수 있는 글은 모델에 보내지 않고 400 으로 거절하며, 하루 횟수도 쓰지 않는다")
    void refusesReligiousWish() {
        saveClub("별무리", ClubCategory.HOBBY, "별을 봐요");

        recommend(Map.of("wish", "기독교 동아리 찾아요")).statusCode(HttpStatus.BAD_REQUEST.value())
                .body("code", equalTo("AI_RECOMMENDATION_RELIGIOUS_WISH"));

        verify(aiTextClient, never()).embed(any(), anyList(), any());
        verify(aiTextClient, never()).complete(any(), any(), any(), any());
        recommend(Map.of("wish", "별 보기")).statusCode(HttpStatus.OK.value()).body("data.remainingToday", equalTo(2));
    }

    private ValidatableResponse recommend(Object requestBody) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION,
                        "Bearer " + jwtTokenProvider.createToken(student.getId(), student.getRole().name()))
                .contentType(ContentType.JSON)
                .body(requestBody)
                .when().post(RECOMMENDATION_PATH)
                .then();
    }

    private static Map<String, Object> choices(Map<String, Object> choices) {
        return Map.of("choices", choices);
    }

    /** 고르기에 마지막으로 보낸 글. */
    private JsonNode sentRequest() {
        ArgumentCaptor<String> userPrompt = ArgumentCaptor.captor();
        verify(aiTextClient, atLeastOnce())
                .complete(eq(AiFeature.CLUB_RECOMMENDATION), anyString(), userPrompt.capture(), eq(Duration.ofSeconds(25)));
        try {
            return objectMapper.readTree(userPrompt.getValue());
        } catch (JsonProcessingException malformedJson) {
            throw new AssertionError(malformedJson);
        }
    }

    private static List<String> namesIn(JsonNode request, String listName) {
        return request.path(listName).findValuesAsText("name");
    }

    private Club saveClub(String name, ClubCategory category, String description) {
        Club club = clubRepository.save(Club.create(name, category, null, description, null));
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", club.getId());
        return club;
    }

    private void saveDepartmentClub(String name, String department, String description) {
        jdbcTemplate.update("UPDATE club SET department = ? WHERE id = ?",
                department, saveClub(name, ClubCategory.HOBBY, description).getId());
    }

    private Recruitment saveRecruitment(Club club, TargetRole targetRole) {
        return recruitmentRepository.save(Recruitment.createWithOptions(club, "모집", "내용", TODAY, TODAY.plusDays(7), 10,
                ApplicationMode.SELF, null, false, targetRole, null, null, false));
    }

    private void closeRecruitment(Recruitment recruitment) {
        jdbcTemplate.update("UPDATE recruitment SET status = 'CLOSED' WHERE id = ?", recruitment.getId());
    }
}
