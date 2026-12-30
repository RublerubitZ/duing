package com.duing.domain.clubmember.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.entry;
import static org.hamcrest.Matchers.equalTo;

import com.auth0.jwt.JWT;
import com.auth0.jwt.algorithms.Algorithm;
import com.duing.common.IntegrationTestBase;
import com.duing.common.MutableClockConfig;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.entity.ClubRosterCheckResult;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.repository.ClubRosterCheckRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

@Import({TestcontainersConfiguration.class, MutableClockConfig.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ClubRosterCheckControllerTest extends IntegrationTestBase {

    private static final String PATH = "/api/v1/clubs/{clubId}/roster-check";
    private static final LocalDate WITHIN_FIRST_TERM_CHECK = LocalDate.of(2027, 2, 20);

    @LocalServerPort
    private int port;

    @Autowired
    private MutableClockConfig mutableClockConfig;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private ClubRepository clubRepository;

    @Autowired
    private ClubMemberRepository clubMemberRepository;

    @Autowired
    private ClubRosterCheckRepository rosterCheckRepository;

    @Autowired
    private JwtTokenProvider jwtTokenProvider;

    @Autowired
    private JdbcTemplate jdbcTemplate;

    @Autowired
    private TransactionTemplate transactionTemplate;

    @Autowired
    private Clock clock;

    @Value("${jwt.secret}")
    private String jwtSecret;

    private Club club;
    private User leader;
    private User officer;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        mutableClockConfig.setToday(WITHIN_FIRST_TERM_CHECK);
        club = saveActiveClub("점검동아리");
        leader = saveMember(club, ClubMemberRole.LEADER);
        officer = saveMember(club, ClubMemberRole.OFFICER);
    }

    @ParameterizedTest(name = "{0} → pending={1}")
    @CsvSource({
            "2027-02-14, false, , , ",
            "2027-02-15, true, 2027, 1, 2027-03-14",
            "2027-03-14, true, 2027, 1, 2027-03-14",
            "2027-03-15, false, , , ",
            "2027-08-18, true, 2027, 2, 2027-09-14",
            "2027-09-15, false, , , "
    })
    @DisplayName("학기 시작 앞뒤 2주 동안만 점검할 것이 있고, 아니면 학기·마감일은 null 이다")
    void pendingOnlyWithinTwoWeeksAroundSemesterStart(LocalDate today, boolean pending, Integer semesterYear,
                                                      Integer semesterTerm, String endsOn) {
        mutableClockConfig.setToday(today);

        Map<String, Object> data = getStatus(leader, club)
                .statusCode(HttpStatus.OK.value())
                .extract().jsonPath().getMap("data");

        assertThat(data).containsOnly(entry("pending", pending), entry("semesterYear", semesterYear),
                entry("semesterTerm", semesterTerm), entry("endsOn", endsOn));
    }

    @Test
    @DisplayName("임원도 점검할 것을 보고, 임원이 끝내면 회장에게도 사라진다")
    void officerCanFinishForWholeClub() {
        assertPending(officer, club, true);

        record(officer, club, 2027, 1, "DONE").statusCode(HttpStatus.NO_CONTENT.value());

        assertPending(officer, club, false);
        assertPending(leader, club, false);
        assertOnlyRecord(ClubRosterCheckResult.DONE, officer, clock.instant());
    }

    @Test
    @DisplayName("임원은 숨길 수 없고(403), 회장이 숨기면 임원에게도 사라진다")
    void onlyLeaderCanSkip() {
        record(officer, club, 2027, 1, "SKIPPED").statusCode(HttpStatus.FORBIDDEN.value());
        assertPending(leader, club, true);

        record(leader, club, 2027, 1, "SKIPPED").statusCode(HttpStatus.NO_CONTENT.value());

        assertPending(leader, club, false);
        assertPending(officer, club, false);
        assertOnlyRecord(ClubRosterCheckResult.SKIPPED, leader, clock.instant());
    }

    @Test
    @DisplayName("일반 부원·비회원·다른 동아리 회장은 조회도 기록도 403 이다")
    void othersAreForbidden() {
        User member = saveMember(club, ClubMemberRole.MEMBER);
        User outsider = userRepository.save(UserFixture.unique());
        User otherClubLeader = saveMember(saveActiveClub("다른동아리"), ClubMemberRole.LEADER);

        for (User forbidden : List.of(member, outsider, otherClubLeader)) {
            getStatus(forbidden, club).statusCode(HttpStatus.FORBIDDEN.value());
            record(forbidden, club, 2027, 1, "DONE").statusCode(HttpStatus.FORBIDDEN.value());
            record(forbidden, club, 2027, 1, "SKIPPED").statusCode(HttpStatus.FORBIDDEN.value());
        }
        assertThat(rosterCheckRepository.count()).isZero();
    }

    @Test
    @DisplayName("권한이 없으면 이미 끝난 학기나 기간 밖이어도 204·409 가 아니라 403 이다")
    void permissionIsCheckedFirst() {
        User member = saveMember(club, ClubMemberRole.MEMBER);
        record(leader, club, 2027, 1, "DONE").statusCode(HttpStatus.NO_CONTENT.value());

        record(member, club, 2027, 1, "DONE").statusCode(HttpStatus.FORBIDDEN.value());
        record(officer, club, 2027, 1, "SKIPPED").statusCode(HttpStatus.FORBIDDEN.value());

        mutableClockConfig.setToday(LocalDate.of(2027, 9, 15));
        getStatus(member, club).statusCode(HttpStatus.FORBIDDEN.value());
        record(member, club, 2027, 2, "DONE").statusCode(HttpStatus.FORBIDDEN.value());
        record(officer, club, 2027, 2, "SKIPPED").statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("비로그인의 조회·기록과 만료된 토큰의 조회는 401 이다 — clubs/** GET permitAll 보다 앞선 규칙 잠금")
    void anonymousAndExpiredTokenAreUnauthorized() {
        String expiredToken = JWT.create()
                .withSubject(String.valueOf(leader.getId()))
                .withClaim("role", leader.getRole().name())
                .withClaim("tokenVersion", leader.getTokenVersion())
                .withIssuedAt(new Date(System.currentTimeMillis() - 120_000))
                .withExpiresAt(new Date(System.currentTimeMillis() - 60_000))
                .sign(Algorithm.HMAC256(jwtSecret));

        RestAssured.given()
                .when().get(PATH, club.getId())
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + expiredToken)
                .when().get(PATH, club.getId())
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
        RestAssured.given()
                .contentType(ContentType.JSON)
                .body(Map.of("semesterYear", 2027, "semesterTerm", 1, "result", "DONE"))
                .when().put(PATH, club.getId())
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
        assertThat(rosterCheckRepository.count()).isZero();
    }

    @Test
    @DisplayName("이미 끝난 학기에 다시 보내면 기간이 지났어도 204 이고 처음 기록이 남는다")
    void firstRecordRemainsWhenSentAgain() {
        Instant firstActedAt = clock.instant();
        record(officer, club, 2027, 1, "DONE").statusCode(HttpStatus.NO_CONTENT.value());

        mutableClockConfig.setToday(WITHIN_FIRST_TERM_CHECK.plusDays(1));
        record(leader, club, 2027, 1, "SKIPPED").statusCode(HttpStatus.NO_CONTENT.value());
        mutableClockConfig.setToday(LocalDate.of(2027, 3, 15));
        record(leader, club, 2027, 1, "DONE").statusCode(HttpStatus.NO_CONTENT.value());

        assertOnlyRecord(ClubRosterCheckResult.DONE, officer, firstActedAt);
    }

    @Test
    @DisplayName("회장과 임원의 요청이 동시에 와도 한 행만 남고 둘 다 204 다")
    void concurrentRequestsLeaveSingleRecord() throws Exception {
        ExecutorService pool = Executors.newFixedThreadPool(2);
        try {
            // SHARE 잠금은 조회는 두고 INSERT 만 막는다 — 두 요청이 모두 '기록 없음'을 읽고 INSERT 앞에 멈춘 뒤에 함께 풀린다.
            List<Future<Integer>> responses = transactionTemplate.execute(status -> {
                jdbcTemplate.execute("LOCK TABLE club_roster_check IN SHARE MODE");
                List<Future<Integer>> submitted = List.of(
                        pool.submit(() -> record(leader, club, 2027, 1, "SKIPPED").extract().statusCode()),
                        pool.submit(() -> record(officer, club, 2027, 1, "DONE").extract().statusCode()));
                awaitBlockedInserts(2);
                return submitted;
            });

            for (Future<Integer> response : responses) {
                assertThat(response.get(20, TimeUnit.SECONDS)).isEqualTo(HttpStatus.NO_CONTENT.value());
            }
        } finally {
            pool.shutdownNow();
            assertThat(pool.awaitTermination(20, TimeUnit.SECONDS)).isTrue();
        }

        assertThat(rosterCheckRepository.count()).isEqualTo(1);
    }

    @ParameterizedTest(name = "{0} 에 {1}학년도 {2}학기")
    @CsvSource({
            "2027-03-15, 2027, 1",
            "2027-02-14, 2026, 2",
            "2027-02-15, 2026, 2",
            "2027-02-20, 2027, 2"
    })
    @DisplayName("기간 밖이거나 점검 학기가 아닌 학기의 기록은 409 ROSTER_CHECK_CLOSED 다")
    void closedPeriodOrOtherSemesterIsRejected(LocalDate today, int semesterYear, int semesterTerm) {
        mutableClockConfig.setToday(today);

        record(leader, club, semesterYear, semesterTerm, "DONE")
                .statusCode(HttpStatus.CONFLICT.value())
                .body("code", equalTo("ROSTER_CHECK_CLOSED"))
                .body("message", equalTo("지금은 명단을 점검하는 기간이 아닙니다."));

        assertThat(rosterCheckRepository.count()).isZero();
    }

    @Test
    @DisplayName("1학기에 끝냈어도 8/18 에는 2학기 점검이 다시 나온다")
    void nextSemesterIsPendingAgain() {
        record(leader, club, 2027, 1, "DONE").statusCode(HttpStatus.NO_CONTENT.value());
        assertPending(leader, club, false);

        mutableClockConfig.setToday(LocalDate.of(2027, 8, 18));

        getStatus(leader, club)
                .statusCode(HttpStatus.OK.value())
                .body("data.pending", equalTo(true))
                .body("data.semesterTerm", equalTo(2));
    }

    @Test
    @DisplayName("회장뿐이거나 탈퇴한 계정의 멤버십만 남은 동아리는 점검할 것이 없다")
    void clubWithoutActualMembersIsNotPending() {
        Club smallClub = saveActiveClub("회장뿐인동아리");
        User smallClubLeader = saveMember(smallClub, ClubMemberRole.LEADER);
        assertPending(smallClubLeader, smallClub, false);

        User withdrawing = saveMember(smallClub, ClubMemberRole.MEMBER);
        assertPending(smallClubLeader, smallClub, true);

        // 지금의 탈퇴는 멤버십도 함께 지운다 — 그 전에 탈퇴한 계정처럼 멤버십 행만 남긴다.
        jdbcTemplate.update("UPDATE users SET deleted_at = NOW() WHERE id = ?", withdrawing.getId());
        assertPending(smallClubLeader, smallClub, false);
    }

    @Test
    @DisplayName("회장이 남은 부원을 모두 탈퇴 처리해 혼자 남아도 점검을 끝낼 수 있다")
    void leaderCanFinishAfterRemovingEveryone() {
        Long officerMemberId = clubMemberRepository.findByClubIdAndUserId(club.getId(), officer.getId())
                .orElseThrow().getId();
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, bearer(leader))
                .when().delete("/api/v1/clubs/{clubId}/members/{memberId}", club.getId(), officerMemberId)
                .then().statusCode(HttpStatus.NO_CONTENT.value());
        assertPending(leader, club, false);

        // 화면은 탈퇴 처리를 마친 뒤 DONE 을 보낸다 — 기록에 부원 수 검사를 더하면 이 순서가 깨진다.
        record(leader, club, 2027, 1, "DONE").statusCode(HttpStatus.NO_CONTENT.value());

        assertOnlyRecord(ClubRosterCheckResult.DONE, leader, clock.instant());
    }

    @Test
    @DisplayName("활성이 아닌 동아리는 회장도 조회·기록이 403 이고 상태 안내를 받는다")
    void inactiveClubIsForbidden() {
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        getStatus(leader, club)
                .statusCode(HttpStatus.FORBIDDEN.value())
                .body("message", equalTo("운영 종료된 동아리입니다."));
        for (String result : List.of("DONE", "SKIPPED")) {
            record(leader, club, 2027, 1, result)
                    .statusCode(HttpStatus.FORBIDDEN.value())
                    .body("message", equalTo("운영 종료된 동아리입니다."));
        }
    }

    @ParameterizedTest
    @ValueSource(strings = {
            "{\"semesterTerm\": 1, \"result\": \"DONE\"}",
            "{\"semesterYear\": 2027, \"result\": \"DONE\"}",
            "{\"semesterYear\": 2027, \"semesterTerm\": 3, \"result\": \"DONE\"}",
            "{\"semesterYear\": 2027, \"semesterTerm\": 1}",
            "{\"semesterYear\": 2027, \"semesterTerm\": 1, \"result\": \"UNKNOWN\"}"
    })
    @DisplayName("학년도·학기·결과가 빠졌거나 허용되지 않은 값이면 400 이다")
    void invalidBodyIsBadRequest(String body) {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, bearer(leader))
                .contentType(ContentType.JSON)
                .body(body)
                .when().put(PATH, club.getId())
                .then().statusCode(HttpStatus.BAD_REQUEST.value());
    }

    private void assertPending(User user, Club targetClub, boolean pending) {
        getStatus(user, targetClub)
                .statusCode(HttpStatus.OK.value())
                .body("data.pending", equalTo(pending));
    }

    private void assertOnlyRecord(ClubRosterCheckResult result, User actor, Instant actedAt) {
        assertThat(rosterCheckRepository.findAll()).singleElement().satisfies(rosterCheck -> {
            assertThat(rosterCheck.getClubId()).isEqualTo(club.getId());
            assertThat(rosterCheck.getSemesterYear()).isEqualTo(2027);
            assertThat(rosterCheck.getSemesterTerm()).isEqualTo(1);
            assertThat(rosterCheck.getResult()).isEqualTo(result);
            assertThat(rosterCheck.getActedBy()).isEqualTo(actor.getId());
            assertThat(rosterCheck.getActedAt()).isEqualTo(actedAt);
        });
    }

    /** 점검 기록 테이블의 잠금을 기다리는 INSERT 가 {@code expected} 개가 될 때까지 기다린다. */
    private void awaitBlockedInserts(int expected) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(20);
        while (jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pg_locks WHERE NOT granted AND relation = 'club_roster_check'::regclass",
                Integer.class) < expected) {
            assertThat(System.nanoTime()).as("두 요청이 모두 INSERT 앞에서 대기해야 한다").isLessThan(deadline);
            try {
                Thread.sleep(20);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(interrupted);
            }
        }
    }

    private ValidatableResponse getStatus(User user, Club targetClub) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, bearer(user))
                .when().get(PATH, targetClub.getId())
                .then();
    }

    private ValidatableResponse record(User user, Club targetClub, int semesterYear, int semesterTerm, String result) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, bearer(user))
                .contentType(ContentType.JSON)
                .body(Map.of("semesterYear", semesterYear, "semesterTerm", semesterTerm, "result", result))
                .when().put(PATH, targetClub.getId())
                .then();
    }

    private String bearer(User user) {
        return "Bearer " + jwtTokenProvider.createToken(user.getId(), user.getRole().name());
    }

    private Club saveActiveClub(String name) {
        Club saved = clubRepository.save(ClubFixture.academic(name));
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", saved.getId());
        return saved;
    }

    private User saveMember(Club targetClub, ClubMemberRole role) {
        User user = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.of(targetClub, user, role));
        return user;
    }
}
