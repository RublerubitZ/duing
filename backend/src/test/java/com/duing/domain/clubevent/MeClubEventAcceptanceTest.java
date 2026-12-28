package com.duing.domain.clubevent;

import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasItem;
import static org.hamcrest.Matchers.hasSize;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubevent.entity.ClubEvent;
import com.duing.domain.clubevent.repository.ClubEventRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import java.time.LocalDate;
import java.time.LocalDateTime;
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
 * 내 동아리 일정 묶음 조회의 노출 범위 검증.
 *
 * <p>동아리별 조회는 requireActiveMember 로 한 동아리씩 막지만, 묶음 조회는 그 판정을 쿼리 조건 하나가 대신한다.
 * 조건이 빠지면 남의 동아리·탈퇴한 동아리·비 ACTIVE 동아리의 내부 일정이 조용히 섞인다(fail-open).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class MeClubEventAcceptanceTest extends IntegrationTestBase {

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired ClubEventRepository eventRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;

    private User viewer;
    private String viewerToken;
    private Long eventCreatorId;
    // 절대 날짜는 CI 시한폭탄이라 오늘 기준 상대 날짜로만 구성한다.
    private final LocalDateTime baseStartAt = LocalDateTime.now().plusDays(3).withNano(0);
    private final String windowQuery =
            "?from=" + LocalDate.now().minusDays(1) + "&to=" + LocalDate.now().plusDays(30);

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        viewer = userRepository.save(UserFixture.unique());
        viewerToken = jwtTokenProvider.createToken(viewer.getId(), viewer.getRole().name());
        eventCreatorId = userRepository.save(UserFixture.unique()).getId();
    }

    @Test
    @DisplayName("회원인 여러 동아리의 일정을 동아리 정보와 함께 시작일 순으로 합쳐 반환한다 — 역할 무관")
    void listMergesEventsAcrossMyClubsSortedByStart() {
        Club memberClub = saveClub("밴드부", ClubStatus.ACTIVE);
        Club officerClub = saveClub("사진부", ClubStatus.ACTIVE);
        Club leaderClub = saveClub("독서부", ClubStatus.ACTIVE);
        Club otherClub = saveClub("남의 동아리", ClubStatus.ACTIVE);
        join(memberClub, ClubMemberRole.MEMBER);
        join(officerClub, ClubMemberRole.OFFICER);
        join(leaderClub, ClubMemberRole.LEADER);
        // 남의 동아리에도 회원이 있어야 서브쿼리의 사용자 조건이 빠졌을 때 이 테스트가 깨진다.
        User otherUser = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.of(otherClub, otherUser, ClubMemberRole.MEMBER));

        Long thirdEventId = saveEvent(memberClub.getId(), "정기 공연", baseStartAt.plusDays(2));
        Long firstEventId = saveEvent(officerClub.getId(), "출사", baseStartAt);
        Long secondEventId = saveEvent(leaderClub.getId(), "독서 모임", baseStartAt.plusDays(1));
        saveEvent(otherClub.getId(), "남의 일정", baseStartAt);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerToken)
                .when().get("/api/v1/me/club-events" + windowQuery)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.id", contains(firstEventId.intValue(), secondEventId.intValue(), thirdEventId.intValue()))
                .body("data.clubId", not(hasItem(otherClub.getId().intValue())))
                .body("data[0].clubId", equalTo(officerClub.getId().intValue()))
                .body("data[0].clubName", equalTo("사진부"))
                .body("data[0].title", equalTo("출사"))
                .body("data[0].startAt", notNullValue())
                .body("data[0].endAt", notNullValue())
                .body("data[0].location", equalTo("대강당"));
    }

    @Test
    @DisplayName("비 ACTIVE(운영 중단·승인 대기·반려)·삭제된 동아리, 삭제된 일정, 탈퇴한 멤버십의 일정은 제외된다")
    void listExcludesHiddenClubsEventsAndLeftMemberships() {
        Club activeClub = saveClub("활성 동아리", ClubStatus.ACTIVE);
        Club inactiveClub = saveClub("운영 중단 동아리", ClubStatus.INACTIVE);
        Club pendingClub = saveClub("승인 대기 동아리", ClubStatus.PENDING_APPROVAL);
        Club rejectedClub = saveClub("반려된 동아리", ClubStatus.REJECTED);
        Club deletedClub = saveClub("삭제된 동아리", ClubStatus.ACTIVE);
        Club leftClub = saveClub("탈퇴한 동아리", ClubStatus.ACTIVE);
        join(activeClub, ClubMemberRole.MEMBER);
        join(inactiveClub, ClubMemberRole.MEMBER);
        join(pendingClub, ClubMemberRole.MEMBER);
        join(rejectedClub, ClubMemberRole.MEMBER);
        join(deletedClub, ClubMemberRole.MEMBER);
        ClubMember leftMembership = join(leftClub, ClubMemberRole.MEMBER);

        Long visibleEventId = saveEvent(activeClub.getId(), "정기 공연", baseStartAt);
        Long deletedEventId = saveEvent(activeClub.getId(), "취소된 공연", baseStartAt);
        saveEvent(inactiveClub.getId(), "운영 중단 동아리의 일정", baseStartAt);
        saveEvent(pendingClub.getId(), "승인 대기 동아리의 일정", baseStartAt);
        saveEvent(rejectedClub.getId(), "반려된 동아리의 일정", baseStartAt);
        saveEvent(deletedClub.getId(), "삭제된 동아리의 일정", baseStartAt);
        saveEvent(leftClub.getId(), "탈퇴한 동아리의 일정", baseStartAt);

        eventRepository.deleteById(deletedEventId);
        clubRepository.deleteById(deletedClub.getId());
        clubMemberRepository.delete(leftMembership);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerToken)
                .when().get("/api/v1/me/club-events" + windowQuery)
                .then().statusCode(HttpStatus.OK.value())
                .body("data", hasSize(1))
                .body("data[0].id", equalTo(visibleEventId.intValue()));
    }

    @Test
    @DisplayName("탈퇴 후 재가입해 멤버십 행이 여럿이어도 일정은 한 번씩만 반환된다")
    void rejoinedMembershipDoesNotDuplicateRows() {
        Club club = saveClub("재가입 동아리", ClubStatus.ACTIVE);
        clubMemberRepository.delete(join(club, ClubMemberRole.MEMBER));
        join(club, ClubMemberRole.MEMBER);
        Long eventId = saveEvent(club.getId(), "정기 공연", baseStartAt);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerToken)
                .when().get("/api/v1/me/club-events" + windowQuery)
                .then().statusCode(HttpStatus.OK.value())
                .body("data", hasSize(1))
                .body("data[0].id", equalTo(eventId.intValue()));
    }

    @Test
    @DisplayName("창 시작 전에 시작해 창 안에서 끝나는 일정은 나오고, 창 전에 끝났거나 창 뒤에 시작하는 일정은 빠진다")
    void windowUsesOverlap() {
        LocalDate from = LocalDate.now().plusDays(10);
        LocalDate to = from.plusDays(27);
        Club club = saveClub("밴드부", ClubStatus.ACTIVE);
        join(club, ClubMemberRole.MEMBER);
        Long crossingEventId = saveEvent(club.getId(), "합숙", from.minusDays(2).atTime(9, 0), from.plusDays(1).atTime(18, 0));
        saveEvent(club.getId(), "창 전에 끝난 회의", from.minusDays(1).atTime(19, 0), from.minusDays(1).atTime(21, 0));
        saveEvent(club.getId(), "창 뒤에 시작하는 공연", to.plusDays(1).atTime(9, 0), to.plusDays(1).atTime(11, 0));

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerToken)
                .when().get("/api/v1/me/club-events?from=" + from + "&to=" + to)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.id", contains(crossingEventId.intValue()));
    }

    @Test
    @DisplayName("from 이 to 보다 늦으면 400 을 반환한다")
    void reversedWindowIsBadRequest() {
        LocalDate from = LocalDate.now().plusDays(10);
        LocalDate to = LocalDate.now();
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerToken)
                .when().get("/api/v1/me/club-events?from=" + from + "&to=" + to)
                .then().statusCode(HttpStatus.BAD_REQUEST.value());
    }

    @Test
    @DisplayName("윈도우가 400 일 초과면 400 을 반환한다")
    void windowCap() {
        LocalDate from = LocalDate.now().minusDays(1);
        LocalDate to = LocalDate.now().plusDays(500);
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + viewerToken)
                .when().get("/api/v1/me/club-events?from=" + from + "&to=" + to)
                .then().statusCode(HttpStatus.BAD_REQUEST.value());
    }

    @Test
    @DisplayName("익명 접근은 401 로 차단된다")
    void anonymousIsUnauthorized() {
        RestAssured.given()
                .when().get("/api/v1/me/club-events")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }

    private Club saveClub(String name, ClubStatus status) {
        Club club = clubRepository.save(Club.create(name, ClubCategory.ACADEMIC, null, "설명", null));
        // Club.create 는 항상 PENDING_APPROVAL 로 시작하므로 검증 대상 상태로 직접 전환한다.
        jdbcTemplate.update("UPDATE club SET status = ? WHERE id = ?", status.name(), club.getId());
        return club;
    }

    private ClubMember join(Club club, ClubMemberRole role) {
        return clubMemberRepository.save(ClubMember.of(club, viewer, role));
    }

    private Long saveEvent(Long clubId, String title, LocalDateTime startAt) {
        return saveEvent(clubId, title, startAt, startAt.plusHours(2));
    }

    private Long saveEvent(Long clubId, String title, LocalDateTime startAt, LocalDateTime endAt) {
        ClubEvent event = ClubEvent.create(clubId, title, "설명", startAt, endAt, "대강당", eventCreatorId);
        return eventRepository.save(event).getId();
    }
}
