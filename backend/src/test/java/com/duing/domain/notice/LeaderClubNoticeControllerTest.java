package com.duing.domain.notice;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.greaterThan;
import static org.hamcrest.Matchers.not;
import static org.hamcrest.Matchers.notNullValue;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.notice.entity.Notice;
import com.duing.domain.notice.entity.NoticeCategory;
import com.duing.domain.notice.entity.NoticeClubScopeRole;
import com.duing.domain.notice.entity.NoticeContentFormat;
import com.duing.domain.notice.entity.NoticeTargetClub;
import com.duing.domain.notice.entity.NoticeVisibility;
import com.duing.domain.notice.repository.NoticeRepository;
import com.duing.domain.notice.repository.NoticeTargetClubRepository;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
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

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class LeaderClubNoticeControllerTest extends IntegrationTestBase {

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired NoticeRepository noticeRepository;
    @Autowired NoticeTargetClubRepository targetClubRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    private String leaderToken;
    private String officerToken;
    private String memberToken;
    private Long clubId;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        Club club = clubRepository.save(Club.create("동아리A",
                ClubCategory.ACADEMIC, null, "설명", null));
        clubId = club.getId();
        // Club.create 기본 상태는 PENDING_APPROVAL — 멤버용 공지 조회는 ACTIVE 동아리만 허용되므로,
        // 상태 차단 자체를 검증하는 테스트가 아닌 한 ACTIVE 로 둔다.
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", clubId);

        User leader = saveUser();
        User officer = saveUser();
        User member = saveUser();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        clubMemberRepository.save(ClubMember.of(club, officer, ClubMemberRole.OFFICER));
        clubMemberRepository.save(ClubMember.of(club, member, ClubMemberRole.MEMBER));

        leaderToken = jwtTokenProvider.createToken(leader.getId(), leader.getRole().name());
        officerToken = jwtTokenProvider.createToken(officer.getId(), officer.getRole().name());
        memberToken = jwtTokenProvider.createToken(member.getId(), member.getRole().name());
    }

    private User saveUser() {
        long seq = sequence.incrementAndGet();
        return userRepository.save(User.create("20" + seq, "U" + seq, "h", UserRole.STUDENT,
                Grade.FRESHMAN, College.IT_ENGINEERING, "미설정", "010-0000-0000", LocalDateTime.now()));
    }

    private Long createNoticeAs(String token, String title) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(ContentType.JSON)
                .body(Map.of("title", title, "summary", "요약", "content", "본문",
                        "coverImageUrl", "https://example.com/cover.png"))
                .when().post("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.CREATED.value())
                .body("data", notNullValue())
                .extract().jsonPath().getLong("data");
    }

    @Test
    @DisplayName("LEADER 가 공지를 생성하면 회원 피드에 노출된다")
    void createAndList() {
        Long noticeId = createNoticeAs(leaderToken, "첫 공지");

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.totalElements", greaterThan(0))
                .body("data.content[0].id", equalTo(noticeId.intValue()))
                .body("data.content[0].title", equalTo("첫 공지"));
    }

    @Test
    @DisplayName("OFFICER 가 공지를 수정할 수 있다")
    void officerCanUpdate() {
        Long noticeId = createNoticeAs(leaderToken, "원본");

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + officerToken)
                .contentType(ContentType.JSON)
                .body(Map.of("title", "수정됨"))
                .when().patch("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.NO_CONTENT.value());
    }

    @Test
    @DisplayName("OFFICER 가 삭제하면 회원 피드에서 사라진다")
    void officerCanDelete() {
        Long noticeId = createNoticeAs(leaderToken, "삭제 후보");

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + officerToken)
                .when().delete("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.totalElements", equalTo(0));
    }

    @Test
    @DisplayName("MEMBER 의 삭제 시도는 403 을 반환한다")
    void memberCannotDelete() {
        Long noticeId = createNoticeAs(leaderToken, "삭제 후보");

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().delete("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("LEADER 가 삭제하면 회원 피드에서 사라진다 (soft delete)")
    void leaderCanDelete() {
        Long noticeId = createNoticeAs(leaderToken, "삭제 대상");

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                .when().delete("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.totalElements", equalTo(0));
    }

    @Test
    @DisplayName("임원이 동아리 공지를 지우면 회원 알림함과 안 읽음 수에서 그 공지 알림이 빠진다")
    void officerDeleteRetractsMemberNoticeNotification() {
        Long noticeId = createNoticeAs(leaderToken, "회수 대상");
        assertMemberNoticeNotificationCount(noticeId, 1);
        assertMemberUnreadCount(1);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + officerToken)
                .when().delete("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertMemberNoticeNotificationCount(noticeId, 0);
        assertMemberUnreadCount(0);
    }

    @Test
    @DisplayName("서비스가 동아리 경로 삭제를 거부하면(총동연이 올린 공지) 회원의 공지 알림은 그대로 남는다")
    void rejectedClubDeleteKeepsMemberNoticeNotification() {
        // MEMBER 는 컨트롤러 requireManager 에서 막혀 서비스까지 가지 않는다 — 서비스 소유 확인(403)을 타려면 회장으로 총동연 공지를 지운다.
        User admin = userRepository.save(UserFixture.admin());
        String adminToken = jwtTokenProvider.createToken(admin.getId(), admin.getRole().name());
        Long noticeId = RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .contentType(ContentType.JSON)
                .body(Map.of("title", "총동연 동아리 공지", "summary", "요약", "content", "본문",
                        "coverImageUrl", "https://example.com/cover.png", "category", "GENERAL",
                        "visibility", "CLUB_SCOPED", "clubScopeRole", "ALL_MEMBERS",
                        "targetClubIds", List.of(clubId), "pinned", false))
                .when().post("/api/v1/admin/notices")
                .then().statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data");
        assertMemberNoticeNotificationCount(noticeId, 1);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                .when().delete("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.FORBIDDEN.value());

        assertMemberNoticeNotificationCount(noticeId, 1);
        assertMemberUnreadCount(1);
    }

    @Test
    @DisplayName("회원 한 명의 알림 저장이 실패하면 공지와 나머지 회원의 알림도 함께 되돌려진다")
    void failedNotificationRollsBackNotice() {
        // 테스트마다 공지 id 가 1부터라, 첫 공지가 쓸 중복 키를 미리 넣어 알림 저장을 실패시킨다.
        jdbcTemplate.update("INSERT INTO notification (user_id, type, title, body, dedup_key)"
                + " SELECT user_id, 'NOTICE_TARGETED', '먼저 있던 알림', '본문', 'notice:1' FROM club_member WHERE role = 'MEMBER'");

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("title", "되돌려질 공지", "summary", "요약", "content", "본문"))
                .when().post("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.CONFLICT.value());

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM notice", Long.class)).isZero();
        assertThat(jdbcTemplate.queryForList("SELECT title FROM notification", String.class)).containsExactly("먼저 있던 알림");
    }

    private void assertMemberNoticeNotificationCount(Long noticeId, int expectedCount) {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/me/notifications")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content.findAll { it.linkUrl == '/notices/" + noticeId + "' }.size()", equalTo(expectedCount));
    }

    private void assertMemberUnreadCount(int expectedCount) {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/me/notifications/unread-count")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.count", equalTo(expectedCount));
    }

    @Test
    @DisplayName("MEMBER 가 작성 시도하면 403 을 반환한다")
    void memberCannotCreate() {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .contentType(ContentType.JSON)
                .body(Map.of("title", "회원이 작성", "summary", "요약", "content", "본문",
                        "coverImageUrl", "https://example.com/cover.png"))
                .when().post("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("pinned 공지가 최상단에 나오고 그 다음 createdAt DESC 정렬")
    void pinnedFirstThenCreatedAtDesc() {
        createNoticeAs(leaderToken, "오래된 공지");
        createNoticeAs(leaderToken, "최신 공지");
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("title", "고정 공지", "summary", "요약", "content", "본문",
                        "coverImageUrl", "https://example.com/cover.png", "pinned", true))
                .when().post("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.CREATED.value());

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content[0].title", equalTo("고정 공지"))
                .body("data.content[1].title", equalTo("최신 공지"))
                .body("data.content[2].title", equalTo("오래된 공지"));
    }

    @Test
    @DisplayName("관리자가 작성한(소유 클럽 없는) 공지는 대상 클럽 LEADER 도 수정·삭제할 수 없다 (작성자 경계)")
    void leaderCannotMutateAdminAuthoredNotice() {
        // owning_club_id 없이(=createForClub 가 아닌 관리자 경로) 생성하고 대상에 이 클럽을 포함시킨다.
        // 과거 anyMatch(target==clubId) 가드는 통과시켰지만, owning_club_id 검증은 거부해야 한다.
        Long authorId = saveUser().getId();
        Notice adminNotice = noticeRepository.save(Notice.create(
                "관리자 공지", "요약", "본문", "https://example.com/c.png", null,
                NoticeCategory.GENERAL, List.of(), NoticeVisibility.CLUB_SCOPED,
                NoticeClubScopeRole.ALL_MEMBERS, false, null, false,
                null, null, null, null, null, NoticeContentFormat.MARKDOWN, authorId));
        targetClubRepository.save(new NoticeTargetClub(adminNotice.getId(), clubId));
        Long noticeId = adminNotice.getId();

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                .contentType(ContentType.JSON).body(Map.of("title", "변조 시도"))
                .when().patch("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.FORBIDDEN.value());

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                .when().delete("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("회원이 동아리 공지 상세를 조회하면 본문과 표지를 포함해 200 을 반환한다")
    void memberCanReadDetailWithContent() {
        Long noticeId = createNoticeAs(leaderToken, "상세 공지");

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.id", equalTo(noticeId.intValue()))
                .body("data.title", equalTo("상세 공지"))
                .body("data.content", equalTo("본문"))
                .body("data.coverImageUrl", equalTo("https://example.com/cover.png"));
    }

    @Test
    @DisplayName("HTML 본문 공지는 이미지를 보존하고 스크립트를 제거한 채 HTML 포맷으로 저장된다")
    void clubNoticeStoresSanitizedHtml() {
        Long noticeId = RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("title", "리치 공지", "summary", "요약",
                        "content", "<p>안내</p><img src=\"https://example.com/a.png\" alt=\"포스터\">"
                                + "<script>alert(1)</script>",
                        "coverImageUrl", "https://example.com/cover.png"))
                .when().post("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data");

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.contentFormat", equalTo("HTML"))
                .body("data.content", containsString("https://example.com/a.png"))
                .body("data.content", not(containsString("<script")));
    }

    @Test
    @DisplayName("운영 중단된 동아리에서는 공지를 작성할 수 없다")
    void inactiveClubManagerCannotCreateNotice() {
        // 셋업은 ACTIVE — 운영 중단(INACTIVE) 상태로 직접 전환해 운영 행위 게이트(Part C)를 검증한다.
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", clubId);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + officerToken)
                .contentType(ContentType.JSON)
                .body(Map.of("title", "중단 후 공지", "summary", "요약", "content", "본문",
                        "coverImageUrl", "https://example.com/cover.png"))
                .when().post("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.FORBIDDEN.value())
                .body("ok", equalTo(false))
                .body("message", equalTo("운영 종료된 동아리입니다."));
    }

    @Test
    @DisplayName("운영 중단된 동아리의 멤버는 공지 목록을 조회할 수 없다")
    void inactiveClubMemberCannotListNotices() {
        createNoticeAs(leaderToken, "운영 중 공지");
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", clubId);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.FORBIDDEN.value())
                .body("ok", equalTo(false))
                .body("message", equalTo("운영 종료된 동아리입니다."));
    }

    @Test
    @DisplayName("운영 중단된 동아리의 멤버는 공지 상세를 조회할 수 없다")
    void inactiveClubMemberCannotReadNoticeDetail() {
        Long noticeId = createNoticeAs(leaderToken, "운영 중 공지");
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", clubId);

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.FORBIDDEN.value())
                .body("ok", equalTo(false))
                .body("message", equalTo("운영 종료된 동아리입니다."));
    }

    @Test
    @DisplayName("비-회원이 동아리 공지 상세를 조회하면 403 을 반환한다")
    void nonMemberCannotReadDetail() {
        Long noticeId = createNoticeAs(leaderToken, "비밀 공지");
        User stranger = saveUser();
        String strangerToken = jwtTokenProvider.createToken(stranger.getId(), stranger.getRole().name());

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + strangerToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices/" + noticeId)
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("관리자가 작성한(소유 클럽 없는) 공지는 대상 클럽 네임스페이스 상세로 조회할 수 없다 (403)")
    void adminAuthoredNoticeNotReadableViaClubDetail() {
        Long authorId = saveUser().getId();
        Notice adminNotice = noticeRepository.save(Notice.create(
                "관리자 공지", "요약", "본문", "https://example.com/c.png", null,
                NoticeCategory.GENERAL, List.of(), NoticeVisibility.CLUB_SCOPED,
                NoticeClubScopeRole.ALL_MEMBERS, false, null, false,
                null, null, null, null, null, NoticeContentFormat.MARKDOWN, authorId));
        targetClubRepository.save(new NoticeTargetClub(adminNotice.getId(), clubId));

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices/" + adminNotice.getId())
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("존재하지 않는 공지 상세를 조회하면 404 를 반환한다")
    void notFoundDetailReturns404() {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices/999999")
                .then().statusCode(HttpStatus.NOT_FOUND.value());
    }

    @Test
    @DisplayName("관리자가 OFFICERS_ONLY 로 전환한 동아리 작성 공지는 일반 회원이 상세 조회할 수 없다 (403)")
    void officersOnlyOwnedNoticeNotReadableByMember() {
        Long authorId = saveUser().getId();
        Notice officersNotice = Notice.create(
                "운영진 공지", "요약", "본문", "https://example.com/c.png", null,
                NoticeCategory.GENERAL, List.of(), NoticeVisibility.CLUB_SCOPED,
                NoticeClubScopeRole.OFFICERS_ONLY, false, null, false,
                null, null, null, null, null, NoticeContentFormat.MARKDOWN, authorId);
        officersNotice.assignOwningClub(clubId);
        noticeRepository.save(officersNotice);
        targetClubRepository.save(new NoticeTargetClub(officersNotice.getId(), clubId));

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices/" + officersNotice.getId())
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("다른 동아리가 작성한 공지를 현재 동아리 네임스페이스 상세로 조회하면 403 을 반환한다")
    void crossClubOwnedNoticeNotReadableViaClubDetail() {
        Club otherClub = clubRepository.save(Club.create("동아리B", ClubCategory.ACADEMIC, null, "설명", null));
        // Club.create 기본 상태는 PENDING_APPROVAL — 공지 작성은 운영 행위 게이트(Part C)로 ACTIVE 동아리만
        // 허용되므로, B 동아리 리더의 공지 작성이 통과하도록 ACTIVE 로 둔다.
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", otherClub.getId());
        User otherLeader = saveUser();
        clubMemberRepository.save(ClubMember.asLeader(otherClub, otherLeader));
        String otherLeaderToken = jwtTokenProvider.createToken(otherLeader.getId(), otherLeader.getRole().name());

        Long otherNoticeId = RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + otherLeaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("title", "B 공지", "summary", "요약", "content", "본문",
                        "coverImageUrl", "https://example.com/cover.png"))
                .when().post("/api/v1/clubs/" + otherClub.getId() + "/notices")
                .then().statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data");

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + memberToken)
                .when().get("/api/v1/clubs/" + clubId + "/notices/" + otherNoticeId)
                .then().statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("동아리 내부 공지 목록·단건은 익명 접근 시 401 로 차단된다 — clubs/** GET permitAll 보다 앞선 URL 레이어 잠금")
    void anonymousClubNoticeReadIsUnauthorized() {
        RestAssured.given()
                .when().get("/api/v1/clubs/" + clubId + "/notices")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
        RestAssured.given()
                .when().get("/api/v1/clubs/" + clubId + "/notices/1")
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());
    }
}
