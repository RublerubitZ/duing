package com.duing.domain.application.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.PendingItemsFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.entity.Application;
import com.duing.domain.application.entity.ApplicationStatus;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.application.service.ApplicationService;
import com.duing.domain.application.service.dto.command.UpdateApplicationStatusCommand;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import io.restassured.specification.RequestSpecification;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.TimeUnit;
import java.util.function.Supplier;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 지원 철회와 다른 처리가 겹칠 때의 HTTP 계약 — 먼저 반영된 쪽만 남고, 늦은 쪽은 성공이 아니라 409 를 받는다.
 * 먼저 온 처리를 커밋하지 않은 채 뒤 요청을 보내고, 뒤 요청이 그 행 잠금에 막힌 것을 DB 에서 확인한 다음 커밋한다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ApplicationWithdrawConflictTest extends IntegrationTestBase {

    private static final String STATUS_CONFLICT_MESSAGE = "다른 운영진이 먼저 상태를 변경했습니다. 새로고침 후 다시 시도해주세요.";
    private static final String COMMON_CONFLICT_MESSAGE = "요청을 처리할 수 없습니다. 잠시 후 다시 시도해주세요.";

    @LocalServerPort
    private int port;

    @Autowired private ApplicationService applicationService;
    @Autowired private ApplicationRepository applicationRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private ClubRepository clubRepository;
    @Autowired private ClubMemberRepository clubMemberRepository;
    @Autowired private RecruitmentRepository recruitmentRepository;
    @Autowired private TransactionTemplate transactionTemplate;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private JwtTokenProvider jwtTokenProvider;

    private User leader;
    private User applicant;
    private Application application;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        leader = userRepository.save(UserFixture.unique());
        applicant = userRepository.save(UserFixture.unique());
        Club club = PendingItemsFixture.saveClub(clubRepository, ClubStatus.ACTIVE);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        LocalDate today = LocalDate.now();
        // 면접 없는 모집 — 지원 완료에서 바로 합격으로 바꿀 수 있다.
        Recruitment recruitment = recruitmentRepository.save(Recruitment.create(
                club, "철회경합모집", null, today.minusDays(1), today.plusDays(7), 10));
        application = applicationRepository.save(Application.submit(recruitment, applicant, List.of()));
    }

    @ParameterizedTest
    @EnumSource(value = ApplicationStatus.class, names = {"ON_HOLD", "ACCEPTED", "REJECTED"})
    @DisplayName("운영진이 먼저 상태를 바꾸면 겹친 철회는 성공이 아니라 409 를 받고 지원서는 바뀐 상태로 남는다")
    void withdrawLosesToStatusChange(ApplicationStatus decidedStatus) {
        Response withdrawal = requestBeforeCommitOf(
                () -> applicationService.updateStatus(new UpdateApplicationStatusCommand(
                        application.getId(), leader.getId(), decidedStatus)),
                this::requestWithdraw);

        assertConflict(withdrawal, STATUS_CONFLICT_MESSAGE);
        assertThat(applicationRepository.findById(application.getId()))
                .get().extracting(Application::getStatus).isEqualTo(decidedStatus);
    }

    @Test
    @DisplayName("지원자가 먼저 철회하면 겹친 합격은 409 를 받고, 지원서는 되살아나지 않고 부원으로도 등록되지 않는다")
    void acceptLosesToWithdraw() {
        Response acceptance = requestBeforeCommitOf(
                this::withdraw,
                () -> authorizedRequest(leader)
                        .body(Map.of("status", ApplicationStatus.ACCEPTED))
                        .patch("/api/v1/leader/applications/{applicationId}/status", application.getId()));

        assertConflict(acceptance, STATUS_CONFLICT_MESSAGE);
        assertWithdrawnWithoutMembership();
    }

    @Test
    @DisplayName("지원자가 먼저 철회하면 겹친 일괄 합격은 그 건만 같은 충돌 사유로 실패한다")
    void bulkAcceptReportsWithdrawnApplicationAsConflict() {
        Response bulkAcceptance = requestBeforeCommitOf(
                this::withdraw,
                () -> authorizedRequest(leader)
                        .body(Map.of("applicationIds", List.of(application.getId()),
                                "status", ApplicationStatus.ACCEPTED))
                        .patch("/api/v1/leader/applications/bulk-status"));

        bulkAcceptance.then().statusCode(HttpStatus.OK.value())
                .body("data.updated", equalTo(0))
                .body("data.failures.reason", contains(STATUS_CONFLICT_MESSAGE));
        assertWithdrawnWithoutMembership();
    }

    @Test
    @DisplayName("충돌이 커밋 시점에 드러나는 운영 중단 정리도 500 이 아니라 409 를 받고 철회한 지원서를 되살리지 않는다")
    void pendingCleanupLosesToWithdrawAtCommit() {
        User admin = userRepository.save(UserFixture.admin());
        Long clubId = application.getRecruitment().getClub().getId();
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", clubId);

        Response cleanup = requestBeforeCommitOf(
                this::withdraw,
                () -> authorizedRequest(admin).post("/api/v1/admin/clubs/{clubId}/pending-cleanup", clubId));

        assertConflict(cleanup, COMMON_CONFLICT_MESSAGE);
        assertWithdrawnWithoutMembership();
    }

    @Test
    @DisplayName("같은 지원을 두 창에서 겹쳐 철회하면 늦은 쪽은 409 를 받고 지원서는 한 번만 철회된다")
    void secondWithdrawLosesToFirst() {
        Response secondWithdrawal = requestBeforeCommitOf(this::withdraw, this::requestWithdraw);

        assertConflict(secondWithdrawal, STATUS_CONFLICT_MESSAGE);
        assertWithdrawnWithoutMembership();
    }

    private void withdraw() {
        applicationService.withdraw(application.getId(), applicant.getId());
    }

    private Response requestWithdraw() {
        return authorizedRequest(applicant)
                .delete("/api/v1/users/me/applications/{applicationId}", application.getId());
    }

    private RequestSpecification authorizedRequest(User user) {
        return RestAssured.given()
                .contentType(ContentType.JSON)
                .header(HttpHeaders.AUTHORIZATION,
                        "Bearer " + jwtTokenProvider.createToken(user.getId(), user.getRole().name()));
    }

    private void assertConflict(Response response, String message) {
        response.then().statusCode(HttpStatus.CONFLICT.value()).body("message", equalTo(message));
    }

    private void assertWithdrawnWithoutMembership() {
        Map<String, Object> applicationRow = jdbcTemplate.queryForMap(
                "SELECT status, deleted_at FROM application WHERE id = ?", application.getId());
        assertThat(applicationRow.get("deleted_at")).as("철회한 지원서는 되살아나지 않는다").isNotNull();
        assertThat(applicationRow.get("status")).isEqualTo(ApplicationStatus.SUBMITTED.name());
        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM application_status_history", Integer.class))
                .as("되돌아간 상태 변경은 이력도 남기지 않는다").isZero();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member WHERE user_id = ?", Integer.class, applicant.getId()))
                .as("철회한 사람은 부원이 아니다").isZero();
    }

    /** 먼저 온 처리를 반영만 하고 커밋하지 않은 채 요청을 보내, 그 요청이 이 트랜잭션에 막힌 것을 본 뒤 커밋한다. */
    private Response requestBeforeCommitOf(Runnable firstChange, Supplier<Response> overlappingRequest) {
        CompletableFuture<Response> overlapped = transactionTemplate.execute(transaction -> {
            firstChange.run();
            CompletableFuture<Response> started = CompletableFuture.supplyAsync(overlappingRequest);
            awaitBlockedByThisTransaction();
            return started;
        });
        return overlapped.orTimeout(20, TimeUnit.SECONDS).join();
    }

    private void awaitBlockedByThisTransaction() {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        // pg_stat_activity 는 한 트랜잭션 안에서 첫 조회 결과가 굳어, 늘 지금 상태를 주는 pg_locks 로 본다.
        while (jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM pg_locks WHERE NOT granted AND pg_backend_pid() = ANY(pg_blocking_pids(pid))",
                Integer.class) == 0) {
            assertThat(System.nanoTime()).as("겹친 요청이 이 트랜잭션의 행 잠금에 막혀야 한다").isLessThan(deadline);
            try {
                Thread.sleep(20); // 폴링 간격일 뿐이다 — 순서는 행 잠금이 정한다.
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("잠금 대기 확인이 중단되었다.", interrupted);
            }
        }
    }
}
