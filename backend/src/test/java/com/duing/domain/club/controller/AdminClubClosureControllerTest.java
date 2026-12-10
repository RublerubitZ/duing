package com.duing.domain.club.controller;

import static org.hamcrest.Matchers.equalTo;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.ClubClosureService;
import com.duing.domain.club.service.dto.command.CloseClubCommand;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.joincode.entity.ClubJoinCode;
import com.duing.domain.joincode.repository.ClubJoinCodeRepository;
import com.duing.domain.recruitment.entity.ApplicationMode;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.entity.RecruitmentClosedVia;
import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import java.lang.reflect.Field;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.Assertions;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AdminClubClosureControllerTest extends IntegrationTestBase {

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired RecruitmentRepository recruitmentRepository;
    @Autowired ApplicationRepository applicationRepository;
    @Autowired ClubJoinCodeRepository clubJoinCodeRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired ClubClosureService clubClosureService;
    @Autowired PlatformTransactionManager transactionManager;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    private User adminUser;
    private User studentUser;
    private User leaderUser;
    private String adminToken;
    private String studentToken;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        adminUser = saveUser("총동연관리자", UserRole.ADMIN);
        studentUser = saveUser("학생사용자", UserRole.STUDENT);
        leaderUser = saveUser("동아리장후보", UserRole.STUDENT);
        adminToken = jwtTokenProvider.createToken(adminUser.getId(), adminUser.getRole().name());
        studentToken = jwtTokenProvider.createToken(studentUser.getId(), studentUser.getRole().name());
    }

    @Test
    @DisplayName("ADMIN 이 운영 중단(INACTIVE) 동아리를 폐쇄하면 204 가 반환되고 목록에서 사라지며 멤버십이 제거된다")
    void adminClosesInactiveClub() throws Exception {
        Club inactiveClub = saveClubWithLeader("폐쇄대상클럽", ClubStatus.INACTIVE);

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", inactiveClub.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when()
                    .get("/api/v1/admin/clubs?size=100&keyword=폐쇄대상클럽")
                .then()
                    .statusCode(HttpStatus.OK.value())
                    .body("data.content.size()", equalTo(0));

        Assertions.assertTrue(
                clubMemberRepository.findByClubIdAndUserId(inactiveClub.getId(), leaderUser.getId()).isEmpty());

        // 물리 삭제가 아니라 soft-delete 임을 보장 — 행은 남고 deleted_at 만 설정된다.
        LocalDateTime clubDeletedAt = jdbcTemplate.queryForObject(
                "SELECT deleted_at FROM club WHERE id = ?", LocalDateTime.class, inactiveClub.getId());
        Assertions.assertNotNull(clubDeletedAt);
    }

    @Test
    @DisplayName("ACTIVE 동아리를 폐쇄하려 하면 400 이 반환된다")
    void closingActiveClubIsRejected() throws Exception {
        Club activeClub = saveClubWithLeader("운영중클럽", ClubStatus.ACTIVE);

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", activeClub.getId())
                .then()
                    .statusCode(HttpStatus.BAD_REQUEST.value())
                    .body("ok", equalTo(false));
    }

    @Test
    @DisplayName("ADMIN 이 거절(REJECTED) 동아리를 폐쇄하면 204 가 반환되고 soft-delete 되며 멤버십이 제거된다")
    void adminClosesRejectedClub() throws Exception {
        Club rejectedClub = saveClubWithLeader("거절폐쇄클럽", ClubStatus.REJECTED);

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", rejectedClub.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when()
                    .get("/api/v1/admin/clubs?size=100&keyword=거절폐쇄클럽")
                .then()
                    .statusCode(HttpStatus.OK.value())
                    .body("data.content.size()", equalTo(0));

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when()
                    .get("/api/v1/admin/clubs/{clubId}", rejectedClub.getId())
                .then()
                    .statusCode(HttpStatus.NOT_FOUND.value());

        Assertions.assertTrue(
                clubMemberRepository.findByClubIdAndUserId(rejectedClub.getId(), leaderUser.getId()).isEmpty());

        LocalDateTime clubDeletedAt = jdbcTemplate.queryForObject(
                "SELECT deleted_at FROM club WHERE id = ?", LocalDateTime.class, rejectedClub.getId());
        Assertions.assertNotNull(clubDeletedAt);
    }

    @Test
    @DisplayName("승인 대기(PENDING_APPROVAL) 동아리를 폐쇄하려 하면 400 이 반환된다")
    void closingPendingClubIsRejected() throws Exception {
        Club pendingClub = saveClubWithLeader("승인대기폐쇄거부클럽", ClubStatus.PENDING_APPROVAL);

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", pendingClub.getId())
                .then()
                    .statusCode(HttpStatus.BAD_REQUEST.value())
                    .body("ok", equalTo(false));
    }

    @Test
    @DisplayName("재심사 전환과 폐쇄가 동시에 요청되어도 재심사 상태 동아리가 삭제되지 않는다")
    void concurrentReopenAndCloseNeverDeletesPendingClub() throws Exception {
        Club rejectedClub = saveClubWithLeader("경합폐쇄클럽", ClubStatus.REJECTED);
        long clubId = rejectedClub.getId();

        // 트랜잭션 밖에서 실제 HTTP 요청 2개를 동시에 출발시켜, 폐쇄와 상태변경이 같은 행 잠금으로
        // 직렬화되는지 검증한다 (팀 전례: ExecutorService + CountDownLatch 실스레드 경합).
        ExecutorService executor = Executors.newFixedThreadPool(2);
        CountDownLatch ready = new CountDownLatch(2);
        CountDownLatch start = new CountDownLatch(1);
        List<Integer> statusCodes;
        try {
            Future<Integer> closeStatusCode = executor.submit(() -> {
                ready.countDown();
                start.await(5, TimeUnit.SECONDS);
                return RestAssured.given()
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(ContentType.JSON)
                        .when().post("/api/v1/admin/clubs/{clubId}/close", clubId)
                        .then().extract().statusCode();
            });
            Future<Integer> reopenStatusCode = executor.submit(() -> {
                ready.countDown();
                start.await(5, TimeUnit.SECONDS);
                return RestAssured.given()
                        .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                        .contentType(ContentType.JSON)
                        .body(Map.of("status", ClubStatus.PENDING_APPROVAL.name()))
                        .when().patch("/api/v1/admin/clubs/{clubId}/status", clubId)
                        .then().extract().statusCode();
            });
            ready.await(5, TimeUnit.SECONDS);
            start.countDown();
            statusCodes = List.of(
                    closeStatusCode.get(30, TimeUnit.SECONDS),
                    reopenStatusCode.get(30, TimeUnit.SECONDS));
        } finally {
            executor.shutdownNow();
        }

        // 한쪽은 반드시 성공(204)하고, 어느 쪽도 서버 오류(5xx)로 끝나지 않는다
        Assertions.assertTrue(statusCodes.contains(HttpStatus.NO_CONTENT.value()),
                "응답 코드: " + statusCodes);
        Assertions.assertTrue(statusCodes.stream().allMatch(statusCode -> statusCode < 500),
                "응답 코드: " + statusCodes);

        // 불변식: 삭제됐다면 status 는 여전히 REJECTED 여야 한다 — 재심사 대기(PENDING_APPROVAL)
        // 로 전환된 동아리가 soft-delete 되는 조합은 어떤 직렬화 순서에서도 나올 수 없다.
        // (@SQLRestriction 우회를 위해 raw SQL 로 조회)
        Map<String, Object> clubRow = jdbcTemplate.queryForMap(
                "SELECT status, deleted_at FROM club WHERE id = ?", clubId);
        boolean softDeleted = clubRow.get("deleted_at") != null;
        String finalStatus = (String) clubRow.get("status");
        Assertions.assertFalse(softDeleted && "PENDING_APPROVAL".equals(finalStatus),
                "재심사 대기 상태 동아리가 soft-delete 되었습니다: " + clubRow);
    }

    @Test
    @DisplayName("STUDENT 가 폐쇄 엔드포인트를 호출하면 403 이 반환된다")
    void studentCannotCloseClub() throws Exception {
        Club inactiveClub = saveClubWithLeader("학생폐쇄거부클럽", ClubStatus.INACTIVE);

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", inactiveClub.getId())
                .then()
                    .statusCode(HttpStatus.FORBIDDEN.value());
    }

    @Test
    @DisplayName("존재하지 않는 동아리 ID 로 폐쇄를 요청하면 404 가 반환된다")
    void closingMissingClubReturns404() throws Exception {
        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", 999999L)
                .then()
                    .statusCode(HttpStatus.NOT_FOUND.value());
    }

    @Test
    @DisplayName("INACTIVE 동아리 폐쇄 시 모집은 soft-delete 되고 SUBMITTED 지원서는 REJECTED 로 cascade 전환된다")
    void closureRecruitmentAndApplicationCascade() throws Exception {
        // ACTIVE 상태에서 모집·지원서 생성 후 INACTIVE 로 전환
        Club club = saveClubWithLeader("cascade테스트클럽", ClubStatus.ACTIVE);
        Recruitment recruitment = recruitmentRepository.save(
                Recruitment.create(club, "모집공고", "내용",
                        LocalDate.now().minusDays(1), LocalDate.now().plusDays(7), 5));

        User applicant = saveUser("지원자", UserRole.STUDENT);
        Application application = applicationRepository.save(
                Application.submit(recruitment, applicant, List.of()));

        // 모집·지원서는 운영 중(ACTIVE) 동아리에서만 생성되므로, 생성 후 직접 SQL 로 동아리 상태만
        // INACTIVE 로 전환해 폐쇄 가능 상태(2단계 안전장치)를 만든다.
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        long recruitmentId = recruitment.getId();
        long applicationId = application.getId();

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", club.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        // 폐쇄 후 — 모집은 soft-delete 되어 @SQLRestriction 으로 조회에서 제외되고, 지원서는 REJECTED
        Assertions.assertTrue(recruitmentRepository.findById(recruitmentId).isEmpty());
        LocalDateTime recruitmentDeletedAt = jdbcTemplate.queryForObject(
                "SELECT deleted_at FROM recruitment WHERE id = ?", LocalDateTime.class, recruitmentId);
        Assertions.assertNotNull(recruitmentDeletedAt);
        // 폐쇄 모집은 soft-delete 라 엔티티로는 안 보인다 — 행을 직접 읽는다(#1583).
        Map<String, Object> closedRow = jdbcTemplate.queryForMap(
                "SELECT closed_via, closed_by FROM recruitment WHERE id = ?", recruitmentId);
        Assertions.assertEquals("CLUB_CLOSURE", closedRow.get("closed_via"));
        Assertions.assertEquals(adminUser.getId(), ((Number) closedRow.get("closed_by")).longValue());

        Application rejectedApplication = applicationRepository.findById(applicationId).orElseThrow();
        Assertions.assertEquals(ApplicationStatus.REJECTED, rejectedApplication.getStatus());

        // 폐쇄 반려도 단건 반려와 동일한 상태 이력을 남기고, 주체는 폐쇄를 실행한 총동연 관리자다.
        // queryForMap 이 단건을 강제하므로 이력이 정확히 1건임도 함께 검증된다.
        Map<String, Object> historyRow = jdbcTemplate.queryForMap(
                "SELECT previous_status, new_status, changed_by FROM application_status_history "
                        + "WHERE application_id = ?", applicationId);
        Assertions.assertEquals("SUBMITTED", historyRow.get("previous_status"));
        Assertions.assertEquals("REJECTED", historyRow.get("new_status"));
        Assertions.assertEquals(adminUser.getId(), ((Number) historyRow.get("changed_by")).longValue());
    }

    @Test
    @DisplayName("동아리 폐쇄는 이미 마감된 모집의 마감 경로·마감한 사람을 덮지 않는다")
    void closureKeepsRouteOfAlreadyClosedRecruitment() throws Exception {
        Club club = saveClubWithLeader("경로보존클럽", ClubStatus.ACTIVE);
        Recruitment recruitment = recruitmentRepository.save(Recruitment.create(club, "지난모집", "내용",
                LocalDate.now().minusDays(30), LocalDate.now().minusDays(10), 5));
        recruitment.close(LocalDateTime.now(), RecruitmentClosedVia.MANAGER, leaderUser.getId());
        recruitmentRepository.save(recruitment);
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", club.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        Map<String, Object> closedRow = jdbcTemplate.queryForMap(
                "SELECT closed_via, closed_by FROM recruitment WHERE id = ?", recruitment.getId());
        Assertions.assertEquals("MANAGER", closedRow.get("closed_via"));
        Assertions.assertEquals(leaderUser.getId(), ((Number) closedRow.get("closed_by")).longValue());
    }

    @Test
    @DisplayName("폐쇄 트랜잭션이 롤백되면 일괄 반려된 지원서의 상태와 상태 이력이 함께 되돌아간다")
    void closureRollbackRevertsApplicationStatusAndHistoryTogether() throws Exception {
        Club club = saveClubWithLeader("폐쇄롤백클럽", ClubStatus.ACTIVE);
        Recruitment recruitment = recruitmentRepository.save(
                Recruitment.create(club, "롤백대상모집", "내용",
                        LocalDate.now().minusDays(1), LocalDate.now().plusDays(7), 5));
        User applicant = saveUser("롤백지원자", UserRole.STUDENT);
        long applicationId = applicationRepository.save(
                Application.submit(recruitment, applicant, List.of())).getId();
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        // close() 는 @Transactional(REQUIRED) 라 여기서 연 트랜잭션에 합류한다 — 상태 전이와 이력 INSERT 가
        // 폐쇄의 나머지 작업과 같은 커밋 단위에 묶인다는 뜻이고, 그래서 바깥을 롤백하면 둘 다 함께 사라진다.
        // 이력만 별도 트랜잭션으로 새면 폐쇄가 실패한 동아리에 "불합격 처리됨" 이력이 남는다.
        new TransactionTemplate(transactionManager).executeWithoutResult(transaction -> {
            clubClosureService.close(new CloseClubCommand(club.getId(), adminUser.getId(), "롤백 검증"));
            // 롤백 전 확인 — 이력이 애초에 쓰이지 않았다면 아래 "0건" 단언은 공허하게 통과한다.
            // close() 가 마지막에 flush 하므로 같은 트랜잭션의 커넥션으로 미커밋 행이 보인다.
            Assertions.assertEquals(1, countStatusHistory(applicationId), "롤백 전에는 이력이 기록돼 있다");
            transaction.setRollbackOnly();
        });

        String applicationStatus = jdbcTemplate.queryForObject(
                "SELECT status FROM application WHERE id = ?", String.class, applicationId);
        Assertions.assertEquals(ApplicationStatus.SUBMITTED.name(), applicationStatus);
        Assertions.assertEquals(0, countStatusHistory(applicationId));
        LocalDateTime clubDeletedAt = jdbcTemplate.queryForObject(
                "SELECT deleted_at FROM club WHERE id = ?", LocalDateTime.class, club.getId());
        Assertions.assertNull(clubDeletedAt, "폐쇄 자체도 롤백된다");
    }

    @Test
    @DisplayName("동아리 폐쇄 후 공개 모집 캘린더는 500 이 아니라 200 을, 상세는 404 를 반환한다 (소프트삭제 정합성)")
    void closedClubRecruitmentNotServedByPublicEndpoints() throws Exception {
        Club club = saveClubWithLeader("캘린더회귀클럽", ClubStatus.ACTIVE);
        Recruitment recruitment = recruitmentRepository.save(
                Recruitment.create(club, "폐쇄될모집", "내용",
                        LocalDate.of(2030, 6, 1), LocalDate.of(2030, 6, 30), 5));
        long recruitmentId = recruitment.getId();
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", club.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        // 폐쇄된 동아리의 모집이 deleted_at NULL 로 남으면 club 프록시 로딩에서 터져 공개 캘린더가
        // 500 이 된다(회귀 방지). soft-delete 후에는 조회에서 제외되어 200 이어야 한다.
        RestAssured
                .given()
                .when()
                    .get("/api/v1/recruitments?yearMonth=2030-06")
                .then()
                    .statusCode(HttpStatus.OK.value());

        RestAssured
                .given()
                .when()
                    .get("/api/v1/recruitments/{recruitmentId}", recruitmentId)
                .then()
                    .statusCode(HttpStatus.NOT_FOUND.value());
    }

    @Test
    @DisplayName("동아리 폐쇄 후 학생의 내 지원은 목록에서 빠지고, 상세·철회는 500 이 아니라 404 를 반환한다")
    void closedClubApplicationHiddenAndDetailWithdrawReturn404() throws Exception {
        Club club = saveClubWithLeader("내지원폐쇄클럽", ClubStatus.ACTIVE);
        Recruitment recruitment = recruitmentRepository.save(
                Recruitment.create(club, "폐쇄될모집", "내용",
                        LocalDate.now().minusDays(1), LocalDate.now().plusDays(7), 5));
        long applicationId = applicationRepository.save(
                Application.submit(recruitment, studentUser, List.of())).getId();
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());
        // 같은 학생의 다른(운영 중) 동아리 지원 — 목록이 통째로 비어 "빠진다" 단언이 거짓 통과하지 않게 하는 대조군
        Club otherClub = saveClubWithLeader("내지원운영중클럽", ClubStatus.ACTIVE);
        Recruitment otherRecruitment = recruitmentRepository.save(
                Recruitment.create(otherClub, "남는모집", "내용",
                        LocalDate.now().minusDays(1), LocalDate.now().plusDays(7), 5));
        long otherApplicationId = applicationRepository.save(
                Application.submit(otherRecruitment, studentUser, List.of())).getId();

        // 폐쇄 전 기준선 — 목록에 있어야 아래 "빠진다" 단언이 공허하지 않다.
        Assertions.assertTrue(myApplicationIds().containsAll(List.of(applicationId, otherApplicationId)));

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", club.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        // 폐쇄 동아리의 지원은 학생에게 숨긴다(결과 무관) — 목록은 모집·동아리 조인에 붙는 @SQLRestriction 으로 빠진다.
        List<Long> idsAfterClosure = myApplicationIds();
        Assertions.assertFalse(idsAfterClosure.contains(applicationId));
        Assertions.assertTrue(idsAfterClosure.contains(otherApplicationId), "운영 중인 동아리의 지원은 그대로 보인다");

        // 상세·철회가 지원만 읽고 삭제된 모집 프록시를 초기화하면 500 이 된다(회귀 방지) — 목록·면접 API 와 같은 404 여야 한다.
        // 둘 다 보낸 뒤 함께 단언한다(실패 메시지에 두 응답이 모두 보이게). 메시지로 경로 오류의 404 와 가른다.
        Response detail = RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken)
                .when()
                    .get("/api/v1/users/me/applications/{applicationId}", applicationId);
        Response withdrawal = RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken)
                .when()
                    .delete("/api/v1/users/me/applications/{applicationId}", applicationId);
        Assertions.assertEquals(
                List.of(HttpStatus.NOT_FOUND.value(), HttpStatus.NOT_FOUND.value()),
                List.of(detail.statusCode(), withdrawal.statusCode()),
                "[상세, 철회] 상태 코드");
        Assertions.assertEquals("지원 내역을 찾을 수 없습니다.", detail.jsonPath().getString("message"));
        Assertions.assertEquals("지원 내역을 찾을 수 없습니다.", withdrawal.jsonPath().getString("message"));

        LocalDateTime applicationDeletedAt = jdbcTemplate.queryForObject(
                "SELECT deleted_at FROM application WHERE id = ?", LocalDateTime.class, applicationId);
        Assertions.assertNull(applicationDeletedAt, "철회가 거절됐으니 지원 행은 그대로다");
    }

    @Test
    @DisplayName("동아리 폐쇄 후 그 동아리 지원에 대한 운영진 상태 변경·평가는 500 이 아니라 404 다")
    void closedClubApplicationOperatorWritesReturn404() throws Exception {
        Club club = saveClubWithLeader("운영진경로폐쇄클럽", ClubStatus.ACTIVE);
        Recruitment recruitment = recruitmentRepository.save(
                Recruitment.create(club, "폐쇄될모집", "내용",
                        LocalDate.now().minusDays(1), LocalDate.now().plusDays(7), 5));
        long applicationId = applicationRepository.save(
                Application.submit(recruitment, studentUser, List.of())).getId();
        String leaderToken = jwtTokenProvider.createToken(leaderUser.getId(), leaderUser.getRole().name());

        // 기준선(운영 중일 때) — 회장의 평가 저장이 통하므로 아래 404 는 경로·토큰·본문 문제가 아니다.
        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                    .contentType(ContentType.JSON)
                    .body("{\"score\":3,\"memo\":\"기준선\"}")
                .when()
                    .put("/api/v1/leader/applications/{applicationId}/evaluations/me", applicationId)
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", club.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        // 지원부터 읽고 권한 확인 전에 삭제된 모집을 초기화하면 누가 보내든 500 이 된다(회귀 방지) — 없는 지원과 같은 404 여야
        // 존재도 드러나지 않는다. 일괄 변경까지 응답을 모두 받은 뒤 함께 단언한다.
        long missingApplicationId = Long.MAX_VALUE;
        List<Response> responses = List.of(
                RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                        .contentType(ContentType.JSON).body("{\"status\":\"ACCEPTED\"}")
                        .when().patch("/api/v1/leader/applications/{applicationId}/status", applicationId),
                RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                        .contentType(ContentType.JSON).body("{\"score\":5,\"memo\":\"폐쇄 뒤\"}")
                        .when().put("/api/v1/leader/applications/{applicationId}/evaluations/me", applicationId),
                RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                        .when().delete("/api/v1/leader/applications/{applicationId}/evaluations/me", applicationId),
                RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                        .contentType(ContentType.JSON).body("{\"status\":\"ACCEPTED\"}")
                        .when().patch("/api/v1/leader/applications/{applicationId}/status", missingApplicationId));
        Response bulk = RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + leaderToken)
                .contentType(ContentType.JSON)
                .body("{\"applicationIds\":[" + applicationId + "],\"status\":\"ACCEPTED\"}")
                .when().patch("/api/v1/leader/applications/bulk-status");
        List<String> outcomes = new ArrayList<>(responses.stream()
                .map(response -> response.statusCode() + " " + response.jsonPath().getString("message"))
                .toList());
        outcomes.add(bulk.statusCode() + " updated=" + bulk.jsonPath().getString("data.updated")
                + " " + bulk.jsonPath().getString("data.failures[0].reason"));
        String notFound = "404 지원 내역을 찾을 수 없습니다.";
        Assertions.assertEquals(
                List.of(notFound, notFound, notFound, notFound,
                        "200 updated=0 해당 지원서를 처리할 권한이 없거나 존재하지 않습니다."),
                outcomes,
                "[상태 변경, 평가 저장, 평가 삭제, 없는 지원 상태 변경(대조), 일괄 변경]");

        // 아무것도 바뀌지 않았다 — 평가는 기준선 1건·점수 3 그대로(폐쇄 뒤 저장·삭제(soft delete)가 닿지 않음).
        List<Integer> scores = jdbcTemplate.queryForList(
                "SELECT score FROM application_evaluation WHERE application_id = ? AND deleted_at IS NULL",
                Integer.class, applicationId);
        Assertions.assertEquals(List.of(3), scores);
    }

    @Test
    @DisplayName("동아리 폐쇄 시 활성 가입 링크가 폐기되고 학생의 링크 랜딩은 500 이 아니라 404 로 안내된다")
    void closureRevokesJoinCodesAndLandingFailsClosed() throws Exception {
        Club club = saveClubWithLeader("가입링크폐쇄클럽", ClubStatus.ACTIVE);
        Recruitment externalRecruitment = recruitmentRepository.save(Recruitment.createWithOptions(
                club, "외부폼모집", "내용",
                LocalDate.now().minusDays(1), LocalDate.now().plusDays(14), 10,
                ApplicationMode.EXTERNAL, "https://forms.example.com/duing", false,
                TargetRole.MEMBER, null, null, false));
        ClubJoinCode joinCode = clubJoinCodeRepository.save(ClubJoinCode.issue(
                club, externalRecruitment, "CLOSD1", 12, 30, 7, leaderUser.getId()));
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", club.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        // 이미 배포된 링크는 회수할 수 없으므로 서버가 끊어야 한다 — 폐기 시각과 폐기 주체가 남는다.
        Map<String, Object> joinCodeRow = jdbcTemplate.queryForMap(
                "SELECT revoked_at, revoked_by FROM club_join_code WHERE id = ?", joinCode.getId());
        Assertions.assertNotNull(joinCodeRow.get("revoked_at"));
        Assertions.assertEquals(adminUser.getId(), ((Number) joinCodeRow.get("revoked_by")).longValue());

        // 회귀 방지: 링크 랜딩이 soft-delete 된 동아리·모집 프록시를 초기화하며 5xx 로 터지면 안 된다.
        RestAssured
                .given()
                .when()
                    .get("/api/v1/join-codes/{code}", joinCode.getCode())
                .then()
                    .statusCode(HttpStatus.NOT_FOUND.value())
                    .body("message", equalTo("유효하지 않은 가입 링크입니다."));
    }

    @Test
    @DisplayName("동아리 폐쇄 시 부원 초대 링크도 폐기되고 모집 없는 폐기 감사가 남는다")
    void closureRevokesClubInviteLink() throws Exception {
        Club club = saveClubWithLeader("초대링크폐쇄클럽", ClubStatus.ACTIVE);
        // 초대 링크는 모집에 매달리지 않으므로 폐쇄의 모집 id 체인으로는 닿지 않는다(V107).
        ClubJoinCode inviteCode = clubJoinCodeRepository.save(ClubJoinCode.issueClubInvite(
                club, "INVCL1", 13, 30, LocalDateTime.now().plusDays(1), true, leaderUser.getId()));
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", club.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        Map<String, Object> inviteRow = jdbcTemplate.queryForMap(
                "SELECT revoked_at, revoked_by FROM club_join_code WHERE id = ?", inviteCode.getId());
        Assertions.assertNotNull(inviteRow.get("revoked_at"));
        Assertions.assertEquals(adminUser.getId(), ((Number) inviteRow.get("revoked_by")).longValue());

        // 폐기 감사는 링크당 정확히 1건이며(queryForMap 이 단건을 강제), 초대 링크는 귀속 모집이 없어
        // recruitment_id 가 null 이다.
        Map<String, Object> auditRow = jdbcTemplate.queryForMap(
                "SELECT recruitment_id, actor_user_id FROM club_audit_event "
                        + "WHERE event_type = 'JOIN_LINK_REVOKED' AND join_code_id = ?", inviteCode.getId());
        Assertions.assertNull(auditRow.get("recruitment_id"));
        Assertions.assertEquals(adminUser.getId(), ((Number) auditRow.get("actor_user_id")).longValue());

        RestAssured
                .given()
                .when()
                    .get("/api/v1/join-codes/{code}", inviteCode.getCode())
                .then()
                    .statusCode(HttpStatus.NOT_FOUND.value());
    }

    @Test
    @DisplayName("이미 폐기된 초대 링크만 있으면 동아리 폐쇄는 폐기 감사를 남기지 않는다")
    void closureRecordsNoEventWhenInviteLinkAlreadyRevoked() throws Exception {
        Club club = saveClubWithLeader("선폐기초대링크클럽", ClubStatus.ACTIVE);
        ClubJoinCode inviteCode = clubJoinCodeRepository.save(ClubJoinCode.issueClubInvite(
                club, "INVCL2", 13, 30, LocalDateTime.now().plusDays(1), false, leaderUser.getId()));
        // 운영진이 먼저 폐기해 둔 상태 — 폐쇄가 폐기할 것이 없다.
        jdbcTemplate.update("UPDATE club_join_code SET revoked_at = NOW(), revoked_by = ? WHERE id = ?",
                leaderUser.getId(), inviteCode.getId());
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                    .contentType(ContentType.JSON)
                .when()
                    .post("/api/v1/admin/clubs/{clubId}/close", club.getId())
                .then()
                    .statusCode(HttpStatus.NO_CONTENT.value());

        // 일어나지 않은 폐기를 기록하면 이력이 거짓말이 된다(모집 링크 경로와 같은 규약).
        Integer revocationEventCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_audit_event "
                        + "WHERE event_type = 'JOIN_LINK_REVOKED' AND join_code_id = ?",
                Integer.class, inviteCode.getId());
        Assertions.assertEquals(0, revocationEventCount);
        Long revokedById = jdbcTemplate.queryForObject(
                "SELECT revoked_by FROM club_join_code WHERE id = ?", Long.class, inviteCode.getId());
        Assertions.assertEquals(leaderUser.getId(), revokedById, "최초 폐기자가 유지된다");
    }

    private List<Long> myApplicationIds() {
        return RestAssured
                .given()
                    .header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken)
                .when()
                    .get("/api/v1/users/me/applications")
                .then()
                    .statusCode(HttpStatus.OK.value())
                    .extract().jsonPath().getList("data.id", Long.class);
    }

    private int countStatusHistory(long applicationId) {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM application_status_history WHERE application_id = ?",
                Integer.class, applicationId);
    }

    private User saveUser(String name, UserRole role) {
        long unique = sequence.getAndIncrement();
        return userRepository.save(User.create(
                String.format("%010d", unique % 10_000_000_000L),
                name,
                "hashed",
                role,
                Grade.FRESHMAN,
                College.IT_ENGINEERING,
                "미설정",
                "010-0000-0000",
                LocalDateTime.now()
        ));
    }

    private Club saveClubWithLeader(String name, ClubStatus status) throws Exception {
        String uniqueName = name + "-" + sequence.getAndIncrement();
        Club created = Club.create(uniqueName, ClubCategory.ACADEMIC, "분과", "설명", null);
        Field statusField = Club.class.getDeclaredField("status");
        statusField.setAccessible(true);
        statusField.set(created, status);
        Club saved = clubRepository.save(created);
        clubMemberRepository.save(ClubMember.asLeader(saved, leaderUser));
        return saved;
    }
}
