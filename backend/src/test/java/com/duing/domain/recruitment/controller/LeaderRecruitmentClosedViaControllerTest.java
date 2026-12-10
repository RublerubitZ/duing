package com.duing.domain.recruitment.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.RecruitmentClosedVia;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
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

/**
 * 운영진 전용 마감 경로 목록(#1583) — 경로만 주고 마감한 사람은 싣지 않으며, 운영진·ACTIVE 동아리만 받는다.
 * 공개 모집 API 는 운영 중단 동아리를 404 로 숨기므로 경로는 이 인증 경로로만 나간다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class LeaderRecruitmentClosedViaControllerTest extends IntegrationTestBase {

    private static final String CLOSED_VIA_PATH = "/api/v1/leader/clubs/{clubId}/recruitments/closed-via";

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired RecruitmentRepository recruitmentRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    /** 마감 시각은 프로덕션과 같은 seoulClock 으로 찍는다. */
    @Autowired Clock clock;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    private Club club;
    private User leader;
    private User admin;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        leader = userRepository.save(UserFixture.unique());
        admin = userRepository.save(UserFixture.admin());
        club = saveActiveClub("마감경로동아리");
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
    }

    @Test
    @DisplayName("운영진은 경로가 기록된 마감 모집만 모집 id 순으로 받고, 진행 중·레거시·삭제·다른 동아리 모집은 빠진다")
    void leaderGetsRecordedRoutesOnly() {
        Recruitment manualClosed = saveClosed(club, "수동 마감 모집", RecruitmentClosedVia.MANAGER, leader.getId());
        Recruitment autoClosed = saveClosed(club, "자동 마감 모집", RecruitmentClosedVia.AUTO, null);
        Recruitment legacyClosed = saveRecruitment(club, "레거시 마감 모집");
        jdbcTemplate.update("UPDATE recruitment SET status = 'CLOSED', closed_at = NOW() WHERE id = ?",
                legacyClosed.getId());
        Recruitment deletedClosed = saveClosed(club, "삭제된 모집", RecruitmentClosedVia.ADMIN_FORCE, admin.getId());
        recruitmentRepository.delete(deletedClosed);
        saveRecruitment(club, "진행 중 모집");
        Club otherClub = saveActiveClub("다른동아리");
        saveClosed(otherClub, "다른 동아리 모집", RecruitmentClosedVia.MANAGER, leader.getId());

        Response response = getClosedVia(tokenOf(leader), club.getId());

        response.then().statusCode(HttpStatus.OK.value());
        List<Map<String, Object>> closedViaItems = response.jsonPath().getList("data");
        assertThat(closedViaItems)
                .extracting(closedViaItem -> ((Number) closedViaItem.get("recruitmentId")).longValue())
                .containsExactly(manualClosed.getId(), autoClosed.getId());
        assertThat(closedViaItems)
                .extracting(closedViaItem -> closedViaItem.get("closedVia"))
                .containsExactly("MANAGER", "AUTO");
    }

    @Test
    @DisplayName("응답 항목에는 모집 id 와 경로만 있고 마감한 사람은 id·이름 모두 없다")
    void responseCarriesNoCloserIdentity() {
        saveClosed(club, "수동 마감 모집", RecruitmentClosedVia.MANAGER, leader.getId());

        Map<String, Object> closedViaItem = getClosedVia(tokenOf(leader), club.getId()).jsonPath().getMap("data[0]");

        assertThat(closedViaItem).containsOnlyKeys("recruitmentId", "closedVia");
    }

    @Test
    @DisplayName("임원도 받을 수 있고, 같은 동아리 일반 회원·다른 사람·다른 동아리 회장은 403, 비로그인은 401 이다")
    void onlyManagersCanRead() {
        User officer = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
        User plainMember = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.of(club, plainMember, ClubMemberRole.MEMBER));
        User outsider = userRepository.save(UserFixture.unique());
        User otherClubLeader = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.of(saveActiveClub("다른동아리"), otherClubLeader, ClubMemberRole.LEADER));

        getClosedVia(tokenOf(officer), club.getId()).then().statusCode(HttpStatus.OK.value());
        getClosedVia(tokenOf(plainMember), club.getId()).then().statusCode(HttpStatus.FORBIDDEN.value());
        getClosedVia(tokenOf(outsider), club.getId()).then().statusCode(HttpStatus.FORBIDDEN.value());
        getClosedVia(tokenOf(otherClubLeader), club.getId()).then().statusCode(HttpStatus.FORBIDDEN.value());
        RestAssured.given()
                .when().get(CLOSED_VIA_PATH, club.getId())
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    @Test
    @DisplayName("운영 중단 동아리의 운영진은 403 이고, 재활성화하면 운영 중단 일괄 마감 경로를 받는다")
    void inactiveClubIsForbiddenUntilReactivated() {
        Recruitment openRecruitment = saveRecruitment(club, "진행 중 모집");

        patchStatus(club.getId(), "INACTIVE");
        getClosedVia(tokenOf(leader), club.getId()).then().statusCode(HttpStatus.FORBIDDEN.value());

        patchStatus(club.getId(), "ACTIVE");
        Response response = getClosedVia(tokenOf(leader), club.getId());
        response.then().statusCode(HttpStatus.OK.value());
        assertThat(response.jsonPath().getLong("data[0].recruitmentId")).isEqualTo(openRecruitment.getId());
        assertThat(response.jsonPath().getString("data[0].closedVia")).isEqualTo("CLUB_DEACTIVATION");
    }

    private Response getClosedVia(String token, Long clubId) {
        return RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .when()
                    .get(CLOSED_VIA_PATH, clubId);
    }

    private void patchStatus(Long clubId, String nextStatus) {
        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOf(admin))
                    .contentType(ContentType.JSON)
                    .body("{\"status\":\"" + nextStatus + "\"}")
                .when()
                    .patch("/api/v1/admin/clubs/{clubId}/status", clubId)
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());
    }

    private String tokenOf(User user) {
        return jwtTokenProvider.createToken(user.getId(), user.getRole().name());
    }

    private Club saveActiveClub(String name) {
        Club saved = clubRepository.save(ClubFixture.academic(name + "-" + sequence.incrementAndGet()));
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", saved.getId());
        return saved;
    }

    /** 기간은 오늘 기준 상대일 — 시한폭탄 테스트를 만들지 않는다. */
    private Recruitment saveRecruitment(Club targetClub, String title) {
        return recruitmentRepository.save(Recruitment.create(targetClub, title, "내용",
                LocalDate.now().minusDays(10), LocalDate.now().plusDays(10), 10));
    }

    private Recruitment saveClosed(Club targetClub, String title, RecruitmentClosedVia closedVia, Long closedById) {
        Recruitment recruitment = saveRecruitment(targetClub, title);
        recruitment.close(LocalDateTime.now(clock), closedVia, closedById);
        return recruitmentRepository.save(recruitment);
    }
}
