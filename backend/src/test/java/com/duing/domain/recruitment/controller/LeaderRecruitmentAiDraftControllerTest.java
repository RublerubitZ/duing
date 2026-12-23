package com.duing.domain.recruitment.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.willReturn;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.ai.AiCallException;
import com.duing.global.ai.AiFeature;
import com.duing.global.ai.AiTextClient;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import jakarta.persistence.EntityManagerFactory;
import java.time.Duration;
import java.util.HashMap;
import java.util.Map;
import java.util.concurrent.atomic.AtomicBoolean;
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
import org.springframework.test.context.bean.override.mockito.MockitoBean;
import org.springframework.transaction.support.TransactionSynchronizationManager;

/** AI 모집 초안 — 권한·횟수·오류 응답과, 모델을 기다리는 동안 DB 연결을 쥐지 않는지를 HTTP 로 확인한다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class LeaderRecruitmentAiDraftControllerTest extends IntegrationTestBase {

    private static final String AI_DRAFT_PATH = "/api/v1/leader/clubs/{clubId}/recruitments/ai-draft";
    private static final String MODEL_OUTPUT = """
            {"content":"안내문이에요.","questionItems":[
              {"text":"동기","type":"TEXT","required":true,"choices":[]},
              {"text":"요일","type":"SINGLE_CHOICE","required":false,"choices":[{"label":"월"},{"label":"화"}]}]}""";

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired EntityManagerFactory entityManagerFactory;
    @MockitoBean AiTextClient aiTextClient;

    private Club club;
    private User leader;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        leader = userRepository.save(UserFixture.unique());
        club = saveActiveClub("초안동아리");
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        given(aiTextClient.isEnabled()).willReturn(true);
        given(aiTextClient.complete(eq(AiFeature.RECRUITMENT_DRAFT), anyString(), anyString(), eq(Duration.ofSeconds(28))))
                .willReturn(MODEL_OUTPUT);
    }

    @Test
    @DisplayName("회장은 안내문과 질문 초안을 모집 생성 요청과 같은 모양으로 받는다")
    void leaderReceivesDraft() {
        requestDraft(leader, club, "MEMBER", "초보 환영")
                .statusCode(HttpStatus.OK.value())
                .body("data.content", equalTo("안내문이에요."))
                .body("data.questionItems", hasSize(2))
                .body("data.questionItems[0].type", equalTo("TEXT"))
                .body("data.questionItems[0].choices", hasSize(0))
                .body("data.questionItems[1].required", equalTo(false))
                .body("data.questionItems[1].choices[1].label", equalTo("화"));
    }

    @Test
    @DisplayName("모델을 기다리는 동안 트랜잭션도 영속성 컨텍스트도 열려 있지 않다 — DB 연결을 쥐지 않는다")
    void doesNotHoldDatabaseConnectionDuringCall() {
        AtomicBoolean isHoldingConnection = new AtomicBoolean(true);
        given(aiTextClient.complete(any(), anyString(), anyString(), any())).willAnswer(invocation -> {
            isHoldingConnection.set(TransactionSynchronizationManager.isActualTransactionActive()
                    || TransactionSynchronizationManager.hasResource(entityManagerFactory));
            return MODEL_OUTPUT;
        });

        requestDraft(leader, club, "MEMBER", null).statusCode(HttpStatus.OK.value());

        assertThat(isHoldingConnection).isFalse();
    }

    @Test
    @DisplayName("임원은 부원 모집 초안만 받고, 운영진 모집 초안은 회장만 받는다")
    void officerTargetRequiresLeader() {
        User officer = saveMember(ClubMemberRole.OFFICER);

        requestDraft(officer, club, "MEMBER", null).statusCode(HttpStatus.OK.value());
        requestDraft(officer, club, "OFFICER", null).statusCode(HttpStatus.FORBIDDEN.value());
        requestDraft(leader, club, "OFFICER", null).statusCode(HttpStatus.OK.value());
    }

    @Test
    @DisplayName("일반 부원·다른 동아리 회장·운영 중단 동아리는 403, 비로그인은 401 이고 모델을 부르지 않는다")
    void onlyManagersOfActiveClubCanRequest() {
        Club otherClub = saveActiveClub("다른동아리");
        requestDraft(saveMember(ClubMemberRole.MEMBER), club, "MEMBER", null).statusCode(HttpStatus.FORBIDDEN.value());
        requestDraft(leader, otherClub, "MEMBER", null).statusCode(HttpStatus.FORBIDDEN.value());
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());
        requestDraft(leader, club, "MEMBER", null).statusCode(HttpStatus.FORBIDDEN.value());
        RestAssured.given().contentType(ContentType.JSON).body(Map.of("targetRole", "MEMBER", "useInterview", false))
                .when().post(AI_DRAFT_PATH, club.getId())
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());

        verify(aiTextClient, never()).complete(any(), anyString(), anyString(), any());
    }

    @Test
    @DisplayName("거절되거나 꺼져 있던 요청은 세지 않고, 만든 3번 뒤의 4번째는 429 다")
    void countsOnlyAcceptedRequests() {
        User officer = saveMember(ClubMemberRole.OFFICER);
        for (int count = 0; count < 4; count++) {
            requestDraft(officer, club, "OFFICER", null).statusCode(HttpStatus.FORBIDDEN.value());
        }
        given(aiTextClient.isEnabled()).willReturn(false);
        for (int count = 0; count < 4; count++) {
            requestDraft(leader, club, "MEMBER", null)
                    .statusCode(HttpStatus.SERVICE_UNAVAILABLE.value())
                    .body("code", equalTo("AI_DRAFT_DISABLED"));
        }
        given(aiTextClient.isEnabled()).willReturn(true);

        for (int count = 0; count < 3; count++) {
            requestDraft(leader, club, "MEMBER", null).statusCode(HttpStatus.OK.value());
        }
        requestDraft(officer, club, "MEMBER", null)
                .statusCode(HttpStatus.TOO_MANY_REQUESTS.value())
                .body("code", equalTo("AI_DRAFT_CLUB_LIMIT"));
        verify(aiTextClient, times(3)).complete(any(), anyString(), anyString(), any());
    }

    @Test
    @DisplayName("혼잡으로 못 만든 요청은 횟수를 돌려받고, 만들었지만 쓸 수 없던 요청은 횟수를 쓴다")
    void refundsOnlyWhenModelDidNotRun() {
        given(aiTextClient.complete(any(), anyString(), anyString(), any())).willThrow(new AiCallException(AiCallException.Reason.NOT_EXECUTED));
        for (int count = 0; count < 4; count++) {
            requestDraft(leader, club, "MEMBER", null)
                    .statusCode(HttpStatus.BAD_GATEWAY.value())
                    .body("code", equalTo("AI_DRAFT_FAILED"));
        }

        willReturn("초안이 아닌 글").given(aiTextClient).complete(any(), anyString(), anyString(), any());
        for (int count = 0; count < 3; count++) {
            requestDraft(leader, club, "MEMBER", null)
                    .statusCode(HttpStatus.BAD_GATEWAY.value())
                    .body("code", equalTo("AI_DRAFT_FAILED"));
        }
        requestDraft(leader, club, "MEMBER", null).statusCode(HttpStatus.TOO_MANY_REQUESTS.value());
    }

    @Test
    @DisplayName("무료 할당이 바닥나면 503 으로 다시 채워지는 때와 늦어질 수 있음을 안내한다")
    void quotaExhaustedIsServiceUnavailable() {
        given(aiTextClient.complete(any(), anyString(), anyString(), any())).willThrow(new AiCallException(AiCallException.Reason.TOTAL_LIMIT));

        requestDraft(leader, club, "MEMBER", null)
                .statusCode(HttpStatus.SERVICE_UNAVAILABLE.value())
                .body("code", equalTo("AI_DRAFT_QUOTA_EXHAUSTED"))
                .body("message", equalTo("준비된 AI 초안이 모두 쓰였습니다. 매일 오전 9시에 다시 채워지지만 늦어질 수 있습니다."));
    }

    @Test
    @DisplayName("메모가 300자를 넘거나 모집 대상이 없으면 400 이다")
    void invalidRequestIsBadRequest() {
        requestDraft(leader, club, "MEMBER", "가".repeat(301)).statusCode(HttpStatus.BAD_REQUEST.value());
        requestDraft(leader, club, null, null).statusCode(HttpStatus.BAD_REQUEST.value());
        requestDraft(leader, club, "MEMBER", "가".repeat(300)).statusCode(HttpStatus.OK.value());
    }

    private ValidatableResponse requestDraft(User requester, Club targetClub, String targetRole, String memo) {
        Map<String, Object> requestBody = new HashMap<>();
        requestBody.put("targetRole", targetRole);
        requestBody.put("useInterview", false);
        requestBody.put("memo", memo);
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOf(requester))
                .contentType(ContentType.JSON)
                .body(requestBody)
                .when().post(AI_DRAFT_PATH, targetClub.getId())
                .then();
    }

    private User saveMember(ClubMemberRole role) {
        User member = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.of(club, member, role));
        return member;
    }

    private String tokenOf(User user) {
        return jwtTokenProvider.createToken(user.getId(), user.getRole().name());
    }

    private Club saveActiveClub(String name) {
        Club saved = clubRepository.save(ClubFixture.academic(name));
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", saved.getId());
        return saved;
    }
}
