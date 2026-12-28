package com.duing.domain.club.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.photo.entity.ClubPhoto;
import com.duing.domain.club.photo.repository.ClubPhotoRepository;
import com.duing.domain.club.photo.service.ClubPhotoService;
import com.duing.domain.club.photo.service.dto.command.CreateClubPhotoCommand;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.dto.command.CloseClubCommand;
import com.duing.domain.club.service.dto.command.CreateClubCommand;
import com.duing.domain.club.service.dto.command.UpdateClubCommand;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.promotion.entity.PromotionPalette;
import com.duing.domain.promotion.entity.PromotionRenderMode;
import com.duing.domain.promotion.service.PromotionService;
import com.duing.domain.promotion.service.dto.command.CreatePromotionCommand;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.entity.UploadedObject;
import com.duing.global.file.entity.UploadedObjectStatus;
import com.duing.global.file.repository.UploadedObjectRepository;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import java.lang.reflect.Field;
import java.time.Clock;
import java.time.Instant;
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
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** 동아리 도메인의 업로드 활성화 지점(스펙 §3.4: LOGO·COVER·PHOTO) + 만료 업로드 400 HTTP 계약(§6). */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class ClubUploadActivationTest extends IntegrationTestBase {

    private static final String STUB_PREFIX = "/files/stub/";

    @LocalServerPort int port;
    @Autowired ClubService clubService;
    @Autowired ClubClosureService clubClosureService;
    @Autowired ClubPhotoService clubPhotoService;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubPhotoRepository clubPhotoRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired PromotionService promotionService;
    @Autowired UserRepository userRepository;
    @Autowired UploadedObjectRepository uploadedObjectRepository;
    @Autowired Clock clock;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired PlatformTransactionManager platformTransactionManager;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    @BeforeEach
    void setUpPort() {
        RestAssured.port = port;
    }

    private String seedPending(FilePurpose purpose) {
        return seedPending(purpose, 1L);
    }

    private String seedPending(FilePurpose purpose, Long uploaderId) {
        String storageKey = purpose.directory() + "/" + sequence.incrementAndGet() + ".jpg";
        uploadedObjectRepository.save(UploadedObject.pending(storageKey, purpose, uploaderId, Instant.now()));
        return storageKey;
    }

    private String seedActive(FilePurpose purpose) {
        String storageKey = purpose.directory() + "/" + sequence.incrementAndGet() + ".jpg";
        UploadedObject uploadedObject = UploadedObject.pending(storageKey, purpose, 1L, Instant.now());
        uploadedObject.activate(Instant.now());
        uploadedObjectRepository.save(uploadedObject);
        return storageKey;
    }

    private String seedPurged(FilePurpose purpose, Long uploaderId) {
        String storageKey = purpose.directory() + "/" + sequence.incrementAndGet() + ".jpg";
        UploadedObject uploadedObject = UploadedObject.pending(storageKey, purpose, uploaderId, Instant.now());
        uploadedObject.markPurging(Instant.now(clock));
        uploadedObject.markPurged(Instant.now());
        uploadedObjectRepository.save(uploadedObject);
        return storageKey;
    }

    private UploadedObjectStatus statusOf(String storageKey) {
        return uploadedObjectRepository.findByStorageKey(storageKey).orElseThrow().getStatus();
    }

    private Club saveActiveClub() throws Exception {
        Club club = Club.create("활성화클럽-" + sequence.incrementAndGet(), ClubCategory.ACADEMIC, "분과", "설명", null);
        Field statusField = Club.class.getDeclaredField("status");
        statusField.setAccessible(true);
        statusField.set(club, ClubStatus.ACTIVE);
        return clubRepository.save(club);
    }

    private Club saveClubWithStatus(ClubStatus status, String logoUrl) throws Exception {
        Club club = Club.create("상태클럽-" + sequence.incrementAndGet(), ClubCategory.ACADEMIC,
                "분과", "설명", logoUrl);
        Field statusField = Club.class.getDeclaredField("status");
        statusField.setAccessible(true);
        statusField.set(club, status);
        return clubRepository.save(club);
    }

    private UpdateClubCommand updateImages(Long clubId, Long requesterId, String logoUrl, String coverUrl) {
        return updateImages(clubId, requesterId, logoUrl, coverUrl, null);
    }

    private UpdateClubCommand updateImages(Long clubId, Long requesterId, String logoUrl, String coverUrl,
                                           Boolean clearCoverImage) {
        return new UpdateClubCommand(
                clubId, requesterId,
                null, null, null, null, logoUrl, coverUrl,
                null, null, null,
                null, null, null, null, null, null, null,
                null, null, null, null,
                null, null, null, clearCoverImage, null, null, null);
    }

    // UpdateClubCommand 29개 컴포넌트 — 25번째 clearLogoImage 만 true.
    private UpdateClubCommand clearLogo(Long clubId, Long requesterId) {
        return new UpdateClubCommand(
                clubId, requesterId,
                null, null, null, null, null, null,
                null, null, null,
                null, null, null, null, null, null, null,
                null, null, null, null,
                null, null, true, null, null, null, null);
    }

    private String thumbnailUrlOf(Long clubId) {
        return clubRepository.findById(clubId).orElseThrow().getLogoThumbnailUrl();
    }

    /** 로고와 그 썸네일이 걸린 운영 중 동아리 — 썸네일 반영은 서버 경로(조건부 갱신 SQL)를 그대로 쓴다. */
    private Club saveActiveClubWithLogoAndThumbnail(String logoKey, String thumbnailKey) throws Exception {
        Club club = saveClubWithStatus(ClubStatus.ACTIVE, STUB_PREFIX + logoKey);
        clubRepository.setLogoThumbnailUrlIfLogoUnchanged(club.getId(), STUB_PREFIX + logoKey, STUB_PREFIX + thumbnailKey);
        return club;
    }

    @Test
    @DisplayName("총동연이 동아리를 등록하면 로고 업로드가 ACTIVE 가 된다")
    void adminCreateActivatesLogo() {
        User leader = userRepository.save(UserFixture.unique());
        String logoKey = seedPending(FilePurpose.LOGO);

        clubService.create(new CreateClubCommand("등록클럽-" + sequence.incrementAndGet(), ClubCategory.ACADEMIC,
                null, "설명", STUB_PREFIX + logoKey, leader.getId(), false, null, null, null));

        assertThat(statusOf(logoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("운영진이 동아리 정보를 수정하면 로고·커버 업로드가 모두 ACTIVE 가 된다")
    void leaderUpdateActivatesLogoAndCover() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String logoKey = seedPending(FilePurpose.LOGO);
        String coverKey = seedPending(FilePurpose.COVER);

        clubService.update(updateImages(club.getId(), leader.getId(), STUB_PREFIX + logoKey, STUB_PREFIX + coverKey));

        assertThat(statusOf(logoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
        assertThat(statusOf(coverKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("총동연이 동아리 정보를 수정해도 같은 경로로 로고 업로드가 ACTIVE 가 된다")
    void adminUpdateActivatesLogo() throws Exception {
        Club club = saveActiveClub();
        String logoKey = seedPending(FilePurpose.LOGO);

        clubService.updateAsAdmin(updateImages(club.getId(), null, STUB_PREFIX + logoKey, null));

        assertThat(statusOf(logoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("활동 사진을 등록하면 사진 업로드가 ACTIVE 가 된다")
    void photoCreateActivatesPhoto() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String photoKey = seedPending(FilePurpose.PHOTO, leader.getId());

        clubPhotoService.create(new CreateClubPhotoCommand(
                club.getId(), leader.getId(), STUB_PREFIX + photoKey, "캡션", 100, 100));

        assertThat(statusOf(photoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("운영진이 로고를 바꾸고 커버를 비우면 옛 로고·커버 업로드는 RELEASED, 새 로고는 ACTIVE 가 된다")
    void leaderUpdateReleasesReplacedLogoAndClearedCover() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String oldLogoKey = seedPending(FilePurpose.LOGO);
        String oldCoverKey = seedPending(FilePurpose.COVER);
        clubService.update(updateImages(club.getId(), leader.getId(), STUB_PREFIX + oldLogoKey, STUB_PREFIX + oldCoverKey));
        String newLogoKey = seedPending(FilePurpose.LOGO);

        clubService.update(updateImages(club.getId(), leader.getId(), STUB_PREFIX + newLogoKey, null, true));

        assertThat(statusOf(oldLogoKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(oldCoverKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(newLogoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("같은 로고 URL 로 다시 수정하면 로고 업로드는 ACTIVE 그대로다 (해제되지 않음)")
    void leaderUpdateWithSameLogoKeepsActive() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String logoKey = seedPending(FilePurpose.LOGO);
        clubService.update(updateImages(club.getId(), leader.getId(), STUB_PREFIX + logoKey, null));

        clubService.update(updateImages(club.getId(), leader.getId(), STUB_PREFIX + logoKey, null));

        assertThat(statusOf(logoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("활동 사진을 삭제하면 사진 업로드가 RELEASED 가 된다")
    void photoDeleteReleasesUpload() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String photoKey = seedPending(FilePurpose.PHOTO, leader.getId());
        Long photoId = clubPhotoService.create(new CreateClubPhotoCommand(club.getId(), leader.getId(),
                STUB_PREFIX + photoKey, null, null, null)).id();
        assertThat(statusOf(photoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);

        clubPhotoService.delete(club.getId(), leader.getId(), photoId);

        assertThat(statusOf(photoKey)).isEqualTo(UploadedObjectStatus.RELEASED);
    }

    @Test
    @DisplayName("총동연이 동아리를 폐쇄하면 로고·커버·살아 있는 활동 사진·홍보 배너 업로드가 모두 RELEASED 가 된다")
    void closureReleasesLogoCoverAndPhotos() throws Exception {
        User admin = userRepository.save(UserFixture.admin());
        String logoKey = seedActive(FilePurpose.LOGO);
        String coverKey = seedPending(FilePurpose.COVER);
        String photoKey = seedActive(FilePurpose.PHOTO);
        Club club = saveClubWithStatus(ClubStatus.INACTIVE, STUB_PREFIX + logoKey);
        clubService.updateAsAdmin(updateImages(club.getId(), null, null, STUB_PREFIX + coverKey));
        clubPhotoRepository.save(ClubPhoto.create(club, STUB_PREFIX + photoKey, null, null, null, 0));
        String bannerKey = seedPending(FilePurpose.PROMOTION_BANNER);
        promotionService.create(new CreatePromotionCommand(club.getId(), "폐쇄 배너", STUB_PREFIX + bannerKey, null, true, 1,
                admin.getId(), null, null, null, null, PromotionPalette.INK, null, null,
                PromotionRenderMode.SYSTEM_COMPOSED, null, null));
        assertThat(statusOf(bannerKey)).isEqualTo(UploadedObjectStatus.ACTIVE);

        clubClosureService.close(new CloseClubCommand(club.getId(), admin.getId(), "운영 종료"));

        assertThat(statusOf(logoKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(coverKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(photoKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(bannerKey)).isEqualTo(UploadedObjectStatus.RELEASED);
    }

    @Test
    @DisplayName("이미 파기된 업로드로 활동 사진을 등록하면 400 과 만료 안내 메시지를 받고 사진은 저장되지 않는다")
    void purgedUploadIsRejectedWithExpiredMessageOverHttp() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String purgedKey = seedPurged(FilePurpose.PHOTO, leader.getId());
        String token = jwtTokenProvider.createToken(leader.getId(), leader.getRole().name());

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(ContentType.JSON)
                .body("""
                    { "storageKey": "%s", "caption": "만료", "width": 100, "height": 100 }
                    """.formatted(STUB_PREFIX + purgedKey))
            .when()
                .post("/api/v1/clubs/" + club.getId() + "/photos")
            .then()
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", org.hamcrest.Matchers.equalTo("업로드한 이미지가 만료되었습니다. 다시 업로드해주세요."));

        assertThat(clubPhotoRepository.findByClubId(club.getId())).isEmpty();
        assertThat(statusOf(purgedKey)).isEqualTo(UploadedObjectStatus.PURGED);
    }

    @Test
    @DisplayName("다른 사람이 올린 사진으로 활동 사진을 등록하면 400 을 받고 사진은 저장되지 않으며 그 업로드는 PENDING 그대로다")
    void othersUploadIsRejectedAndRolledBackOverHttp() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        User otherUser = userRepository.save(UserFixture.unique());
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String othersKey = seedPending(FilePurpose.PHOTO, otherUser.getId());
        String token = jwtTokenProvider.createToken(leader.getId(), leader.getRole().name());

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(ContentType.JSON)
                .body("""
                    { "storageKey": "%s" }
                    """.formatted(STUB_PREFIX + othersKey))
            .when()
                .post("/api/v1/clubs/" + club.getId() + "/photos")
            .then()
                .statusCode(HttpStatus.BAD_REQUEST.value())
                .body("message", org.hamcrest.Matchers.equalTo("본인이 업로드한 이미지만 첨부할 수 있습니다."));

        assertThat(clubPhotoRepository.findByClubId(club.getId())).isEmpty();
        assertThat(statusOf(othersKey)).isEqualTo(UploadedObjectStatus.PENDING);
    }

    @Test
    @DisplayName("운영진이 로고를 바꾸면 같은 수정에서 썸네일이 비워지고 옛 로고·옛 썸네일 업로드는 RELEASED, 새 로고는 ACTIVE 가 된다")
    void leaderLogoChangeClearsThumbnailAndReleasesOldThumbnail() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        String oldLogoKey = seedActive(FilePurpose.LOGO);
        String oldThumbnailKey = seedActive(FilePurpose.LOGO);
        Club club = saveActiveClubWithLogoAndThumbnail(oldLogoKey, oldThumbnailKey);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String newLogoKey = seedPending(FilePurpose.LOGO);

        clubService.update(updateImages(club.getId(), leader.getId(), STUB_PREFIX + newLogoKey, null));

        assertThat(thumbnailUrlOf(club.getId())).isNull();
        assertThat(statusOf(oldLogoKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(oldThumbnailKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(newLogoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("바깥 트랜잭션이 동아리를 먼저 읽어 둔 뒤 다른 트랜잭션이 커밋한 썸네일도 같은 수정의 로고 변경이 비우고 그 업로드를 RELEASED 로 내린다")
    void logoChangeReleasesThumbnailCommittedAfterClubWasRead() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        String oldLogoKey = seedActive(FilePurpose.LOGO);
        String thumbnailKey = seedActive(FilePurpose.LOGO);
        Club club = saveClubWithStatus(ClubStatus.ACTIVE, STUB_PREFIX + oldLogoKey);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String newLogoKey = seedPending(FilePurpose.LOGO);
        TransactionTemplate generationTransaction = new TransactionTemplate(platformTransactionManager);
        generationTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        transactionTemplate.executeWithoutResult(transactionStatus -> {
            clubRepository.findById(club.getId()).orElseThrow(); // 썸네일 NULL 스냅숏 — 수정이 같은 트랜잭션에서 이 엔티티를 받는다
            // 그사이 생성기가 별도 트랜잭션으로 썸네일을 반영하고 커밋한다.
            generationTransaction.executeWithoutResult(generationStatus -> clubRepository.setLogoThumbnailUrlIfLogoUnchanged(
                    club.getId(), STUB_PREFIX + oldLogoKey, STUB_PREFIX + thumbnailKey));
            clubService.update(updateImages(club.getId(), leader.getId(), STUB_PREFIX + newLogoKey, null));
        });

        assertThat(thumbnailUrlOf(club.getId())).isNull();
        assertThat(statusOf(thumbnailKey)).isEqualTo(UploadedObjectStatus.RELEASED);
    }

    @Test
    @DisplayName("총동연이 로고를 비우면 썸네일도 비워지고 로고·썸네일 업로드가 모두 RELEASED 가 된다")
    void adminClearLogoReleasesThumbnailToo() throws Exception {
        String logoKey = seedActive(FilePurpose.LOGO);
        String thumbnailKey = seedActive(FilePurpose.LOGO);
        Club club = saveActiveClubWithLogoAndThumbnail(logoKey, thumbnailKey);

        clubService.updateAsAdmin(clearLogo(club.getId(), null));

        assertThat(clubRepository.findById(club.getId()).orElseThrow().getLogoUrl()).isNull();
        assertThat(thumbnailUrlOf(club.getId())).isNull();
        assertThat(statusOf(logoKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(thumbnailKey)).isEqualTo(UploadedObjectStatus.RELEASED);
    }

    @Test
    @DisplayName("썸네일이 원본 URL 과 같은(작은 원본) 로고를 바꾸면 로고 해제 경로가 그 키를 RELEASED 로 내리고, 썸네일 쪽은 같은 키를 다시 다루지 않아 예외 없이 끝난다")
    void replacingSmallLogoReleasesSharedKeyWithoutError() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        String logoKey = seedActive(FilePurpose.LOGO);
        Club club = saveActiveClubWithLogoAndThumbnail(logoKey, logoKey);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        String newLogoKey = seedPending(FilePurpose.LOGO);

        clubService.update(updateImages(club.getId(), leader.getId(), STUB_PREFIX + newLogoKey, null));

        assertThat(thumbnailUrlOf(club.getId())).isNull();
        assertThat(statusOf(logoKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(newLogoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("같은 로고 URL 로 다시 수정하면 썸네일과 그 업로드 추적은 그대로다")
    void resendingSameLogoKeepsThumbnail() throws Exception {
        User leader = userRepository.save(UserFixture.unique());
        String logoKey = seedActive(FilePurpose.LOGO);
        String thumbnailKey = seedActive(FilePurpose.LOGO);
        Club club = saveActiveClubWithLogoAndThumbnail(logoKey, thumbnailKey);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));

        clubService.update(updateImages(club.getId(), leader.getId(), STUB_PREFIX + logoKey, null));

        assertThat(thumbnailUrlOf(club.getId())).isEqualTo(STUB_PREFIX + thumbnailKey);
        assertThat(statusOf(thumbnailKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
        assertThat(statusOf(logoKey)).isEqualTo(UploadedObjectStatus.ACTIVE);
    }

    @Test
    @DisplayName("총동연이 동아리를 폐쇄하면 로고 썸네일 업로드도 RELEASED 가 된다")
    void closureReleasesLogoThumbnail() throws Exception {
        User admin = userRepository.save(UserFixture.admin());
        String logoKey = seedActive(FilePurpose.LOGO);
        String thumbnailKey = seedActive(FilePurpose.LOGO);
        Club club = saveClubWithStatus(ClubStatus.INACTIVE, STUB_PREFIX + logoKey);
        clubRepository.setLogoThumbnailUrlIfLogoUnchanged(club.getId(), STUB_PREFIX + logoKey, STUB_PREFIX + thumbnailKey);

        clubClosureService.close(new CloseClubCommand(club.getId(), admin.getId(), "운영 종료"));

        assertThat(statusOf(logoKey)).isEqualTo(UploadedObjectStatus.RELEASED);
        assertThat(statusOf(thumbnailKey)).isEqualTo(UploadedObjectStatus.RELEASED);
    }
}
