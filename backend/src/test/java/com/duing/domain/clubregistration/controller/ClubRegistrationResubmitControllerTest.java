package com.duing.domain.clubregistration.controller;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.equalTo;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.service.ClubClosureService;
import com.duing.domain.club.service.ClubService;
import com.duing.domain.club.service.dto.command.CloseClubCommand;
import com.duing.domain.club.service.dto.command.UpdateClubCommand;
import com.duing.domain.club.service.dto.command.UpdateClubStatusCommand;
import com.duing.domain.clubregistration.service.ClubRegistrationService;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.entity.UploadedObject;
import com.duing.global.file.entity.UploadedObjectStatus;
import com.duing.global.file.repository.UploadedObjectRepository;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.ValidatableResponse;
import java.time.Instant;
import java.util.Map;
import java.util.UUID;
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
class ClubRegistrationResubmitControllerTest extends IntegrationTestBase {

    private static final String STUB_PREFIX = "/files/stub/";
    private static final String REQUESTER_STUDENT_ID = "20261001";

    @LocalServerPort int port;
    @Autowired UserRepository userRepository;
    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired ClubService clubService;
    @Autowired ClubClosureService clubClosureService;
    @Autowired UploadedObjectRepository uploadedObjectRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;

    private User requester;
    private User admin;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        requester = userRepository.save(ClubRegistrationFixture.student(REQUESTER_STUDENT_ID));
        admin = userRepository.save(UserFixture.admin());
    }

    @Test
    @DisplayName("심사 중인 신청이 있으면 새 신청은 409 이고 동아리가 더 생기지 않는다")
    void pendingRegistrationBlocksNewSubmission() {
        clubRegistrationService.submit(ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));

        submit(ClubRegistrationFixture.college("두번째밴드", 7).toRequestBody())
                .statusCode(HttpStatus.CONFLICT.value())
                .body("message", equalTo("심사 중인 동아리 등록 신청이 있습니다. 결과가 나온 뒤 다시 신청해 주세요."));

        assertThat(jdbcTemplate.queryForObject("SELECT COUNT(*) FROM club", Integer.class)).isEqualTo(1);
    }

    @Test
    @DisplayName("반려된 신청이 있으면 다시 신청이 그 건을 취소하고 같은 이름·같은 로고로 새 신청을 받는다")
    void rejectedRegistrationIsReplacedWithSameNameAndLogo() {
        String logoKey = seedLogo(requester.getId());
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.logoUrl = STUB_PREFIX + logoKey;
        Long rejectedClubId = clubRegistrationService.submit(builder.toCommand(requester.getId()));
        reject(rejectedClubId);

        Long newClubId = submit(builder.toRequestBody())
                .statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data.clubId");

        assertThat(newClubId).isNotEqualTo(rejectedClubId);
        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NOT NULL FROM club WHERE id = ?",
                Boolean.class, rejectedClubId)).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NOT NULL FROM club_registration WHERE club_id = ?",
                Boolean.class, rejectedClubId)).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?", Boolean.class, newClubId))
                .isTrue();
        Map<String, Object> newClub = jdbcTemplate.queryForMap(
                "SELECT name, status, logo_url FROM club WHERE id = ?", newClubId);
        assertThat(newClub.get("name")).isEqualTo("공대밴드");
        assertThat(newClub.get("status")).isEqualTo("PENDING_APPROVAL");
        assertThat(newClub.get("logo_url")).isEqualTo(STUB_PREFIX + logoKey);
        assertThat(uploadedObjectRepository.findByStorageKey(logoKey).orElseThrow().getStatus())
                .as("취소 때 해제된 로고가 새 신청에서 다시 활성화된다").isEqualTo(UploadedObjectStatus.ACTIVE);
        assertThat(jdbcTemplate.queryForMap(
                "SELECT actor_user_id, reason FROM club_audit_event WHERE club_id = ? AND event_type = 'CLUB_CLOSED'",
                rejectedClubId))
                .containsEntry("actor_user_id", requester.getId())
                .containsEntry("reason", "등록 신청 취소");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member WHERE club_id = ? AND deleted_at IS NULL",
                Integer.class, rejectedClubId)).isZero();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT role FROM club_member WHERE club_id = ? AND user_id = ? AND deleted_at IS NULL",
                String.class, newClubId, requester.getId())).isEqualTo("LEADER");
    }

    @Test
    @DisplayName("총동연이 로고를 바꾸고 반려했어도 채워진 로고 그대로 다시 신청할 수 있다")
    void resubmissionKeepsLogoReplacedByAdmin() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.logoUrl = STUB_PREFIX + seedLogo(requester.getId());
        Long rejectedClubId = clubRegistrationService.submit(builder.toCommand(requester.getId()));
        String adminLogoKey = seedLogo(admin.getId());
        replaceLogoAsAdmin(rejectedClubId, STUB_PREFIX + adminLogoKey);
        reject(rejectedClubId);
        builder.logoUrl = STUB_PREFIX + adminLogoKey;

        Long newClubId = submit(builder.toRequestBody())
                .statusCode(HttpStatus.CREATED.value())
                .extract().jsonPath().getLong("data.clubId");

        assertThat(jdbcTemplate.queryForObject("SELECT logo_url FROM club WHERE id = ?", String.class, newClubId))
                .isEqualTo(STUB_PREFIX + adminLogoKey);
        assertThat(uploadedObjectRepository.findByStorageKey(adminLogoKey).orElseThrow().getStatus())
                .as("취소 때 해제된 로고가 다시 활성화돼 파기되지 않는다").isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("다시 신청에서도 반려 건의 로고가 아닌 남의 로고는 400 이고 앞선 취소까지 롤백된다")
    void resubmissionRejectsOtherUsersLogo() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.logoUrl = STUB_PREFIX + seedLogo(requester.getId());
        Long rejectedClubId = clubRegistrationService.submit(builder.toCommand(requester.getId()));
        reject(rejectedClubId);
        builder.logoUrl = STUB_PREFIX + seedLogo(admin.getId());

        submit(builder.toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("본인이 업로드한 이미지만 첨부할 수 있습니다."));

        assertThat(jdbcTemplate.queryForObject("SELECT deleted_at IS NULL FROM club WHERE id = ?",
                Boolean.class, rejectedClubId)).isTrue();
    }

    @Test
    @DisplayName("반려 건의 로고와 같아도 두잉에 올린 동아리 로고가 아니면 400 이다")
    void resubmissionRejectsExternalLogoSetByAdmin() {
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        Long rejectedClubId = clubRegistrationService.submit(builder.toCommand(requester.getId()));
        String externalLogoUrl = "https://evil.example.com/logo.png";
        replaceLogoAsAdmin(rejectedClubId, externalLogoUrl);
        reject(rejectedClubId);
        builder.logoUrl = externalLogoUrl;

        submit(builder.toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("로고는 두잉에 올린 동아리 로고 이미지만 쓸 수 있습니다."));
    }

    @Test
    @DisplayName("다시 신청이 요건 검사에서 실패하면 앞선 반려 건 취소까지 롤백된다")
    void failedResubmissionRollsBackCancellation() {
        String logoKey = seedLogo(requester.getId());
        ClubRegistrationFixture.Builder builder = ClubRegistrationFixture.college("공대밴드", 7);
        builder.logoUrl = STUB_PREFIX + logoKey;
        Long rejectedClubId = clubRegistrationService.submit(builder.toCommand(requester.getId()));
        reject(rejectedClubId);
        builder.tagline = "가".repeat(21);

        submit(builder.toRequestBody())
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", equalTo("한 줄 소개는 1~20자여야 합니다."));

        assertThat(jdbcTemplate.queryForMap("SELECT status, deleted_at FROM club WHERE id = ?", rejectedClubId))
                .containsEntry("status", "REJECTED")
                .containsEntry("deleted_at", null);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?",
                Boolean.class, rejectedClubId)).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member WHERE club_id = ? AND deleted_at IS NULL",
                Integer.class, rejectedClubId)).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_audit_event WHERE club_id = ? AND event_type = 'CLUB_CLOSED'",
                Integer.class, rejectedClubId)).isZero();
        assertThat(uploadedObjectRepository.findByStorageKey(logoKey).orElseThrow().getStatus())
                .isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("앞선 신청이 승인됐으면 열린 신청이 아니라 새 신청을 받는다")
    void approvedRegistrationDoesNotBlockNewSubmission() {
        Long approvedClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        clubService.updateStatus(new UpdateClubStatusCommand(approvedClubId, ClubStatus.ACTIVE, null, admin.getId()));

        submit(ClubRegistrationFixture.college("두번째밴드", 5).toRequestBody())
                .statusCode(HttpStatus.CREATED.value());

        assertThat(jdbcTemplate.queryForObject("SELECT status FROM club WHERE id = ?", String.class, approvedClubId))
                .isEqualTo("ACTIVE");
    }

    @Test
    @DisplayName("총동연이 반려 동아리를 폐쇄했으면 열린 신청이 없는 것으로 보고 같은 이름으로 새 신청을 받는다")
    void adminClosedRejectedRegistrationDoesNotBlockNewSubmission() {
        Long rejectedClubId = clubRegistrationService.submit(
                ClubRegistrationFixture.college("공대밴드", 7).toCommand(requester.getId()));
        reject(rejectedClubId);
        clubClosureService.close(new CloseClubCommand(rejectedClubId, admin.getId(), "정리"));

        submit(ClubRegistrationFixture.college("공대밴드", 7).toRequestBody())
                .statusCode(HttpStatus.CREATED.value());

        assertThat(jdbcTemplate.queryForObject(
                "SELECT cancelled_at IS NULL FROM club_registration WHERE club_id = ?",
                Boolean.class, rejectedClubId)).as("총동연 폐쇄는 학생 취소가 아니다").isTrue();
    }

    private void reject(Long clubId) {
        clubService.updateStatus(new UpdateClubStatusCommand(clubId, ClubStatus.REJECTED, "회칙 보완 필요", admin.getId()));
    }

    private void replaceLogoAsAdmin(Long clubId, String logoUrl) {
        clubService.updateAsAdmin(new UpdateClubCommand(clubId, admin.getId(),
                null, null, null, null, logoUrl, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null, null, null, null, null));
    }

    private ValidatableResponse submit(Map<String, Object> body) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + jwtTokenProvider.createToken(
                        requester.getId(), requester.getRole().name(), requester.getTokenVersion()))
                .contentType(ContentType.JSON)
                .body(body)
                .when().post("/api/v1/club-registrations")
                .then();
    }

    private String seedLogo(Long uploaderId) {
        String storageKey = FilePurpose.LOGO.directory() + "/" + UUID.randomUUID() + ".png";
        uploadedObjectRepository.save(UploadedObject.pending(storageKey, FilePurpose.LOGO, uploaderId, Instant.now()));
        return storageKey;
    }
}
