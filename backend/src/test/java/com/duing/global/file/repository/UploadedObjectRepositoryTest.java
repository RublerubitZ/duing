package com.duing.global.file.repository;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.photo.entity.ClubPhoto;
import com.duing.domain.club.photo.repository.ClubPhotoRepository;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubevent.entity.ClubEvent;
import com.duing.domain.clubevent.repository.ClubEventRepository;
import com.duing.domain.federation.entity.FederationInquiry;
import com.duing.domain.federation.entity.FederationInquiryAttachment;
import com.duing.domain.federation.repository.FederationInquiryAttachmentRepository;
import com.duing.domain.federation.repository.FederationInquiryRepository;
import com.duing.domain.globalevent.entity.GlobalEvent;
import com.duing.domain.globalevent.entity.GlobalEventCategory;
import com.duing.domain.globalevent.repository.GlobalEventRepository;
import com.duing.domain.notice.entity.Notice;
import com.duing.domain.notice.entity.NoticeCategory;
import com.duing.domain.notice.entity.NoticeContentFormat;
import com.duing.domain.notice.entity.NoticeVisibility;
import com.duing.domain.notice.repository.NoticeRepository;
import com.duing.domain.promotion.entity.Promotion;
import com.duing.domain.promotion.entity.PromotionPalette;
import com.duing.domain.promotion.entity.PromotionRenderMode;
import com.duing.domain.promotion.entity.PromotionRequest;
import com.duing.domain.promotion.repository.PromotionRepository;
import com.duing.domain.promotion.repository.PromotionRequestRepository;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.entity.UploadedObject;
import com.duing.global.file.entity.UploadedObjectStatus;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.temporal.ChronoUnit;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class UploadedObjectRepositoryTest extends IntegrationTestBase {

    @Autowired UploadedObjectRepository uploadedObjectRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubPhotoRepository clubPhotoRepository;
    @Autowired NoticeRepository noticeRepository;
    @Autowired FederationInquiryRepository federationInquiryRepository;
    @Autowired FederationInquiryAttachmentRepository federationInquiryAttachmentRepository;
    @Autowired UserRepository userRepository;
    @Autowired PromotionRepository promotionRepository;
    @Autowired PromotionRequestRepository promotionRequestRepository;
    @Autowired GlobalEventRepository globalEventRepository;
    @Autowired ClubEventRepository clubEventRepository;
    @Autowired Clock clock;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());
    private final Instant now = Instant.now();

    private UploadedObject save(String storageKey, UploadedObjectStatus status, Instant uploadedAt) {
        UploadedObject uploadedObject = UploadedObject.pending(storageKey, FilePurpose.LOGO, 1L, uploadedAt);
        if (status == UploadedObjectStatus.ACTIVE) uploadedObject.activate(uploadedAt);
        if (status == UploadedObjectStatus.RELEASED) { uploadedObject.activate(uploadedAt); uploadedObject.release(uploadedAt); }
        if (status == UploadedObjectStatus.PURGING) uploadedObject.markPurging(Instant.now(clock));
        if (status == UploadedObjectStatus.PURGED) { uploadedObject.markPurging(Instant.now(clock)); uploadedObject.markPurged(uploadedAt); }
        return uploadedObjectRepository.save(uploadedObject);
    }

    private UploadedObject saveReleased(String storageKey, Instant uploadedAt, Instant releasedAt) {
        UploadedObject uploadedObject = UploadedObject.pending(storageKey, FilePurpose.LOGO, 1L, uploadedAt);
        uploadedObject.activate(uploadedAt);
        uploadedObject.release(releasedAt);
        return uploadedObjectRepository.save(uploadedObject);
    }

    private String uniqueKey(String directory) {
        return directory + "/" + sequence.incrementAndGet() + ".jpg";
    }

    @Test
    @DisplayName("파기 후보 조회는 cutoff 이전에 업로드된 PENDING·PURGING 만 id 오름차순으로, 요청한 상한까지 돌려준다")
    void findsPurgeCandidatesByStatusCutoffOrderAndLimit() {
        Instant old = now.minus(25, ChronoUnit.HOURS);
        Instant recent = now.minus(1, ChronoUnit.HOURS);
        UploadedObject oldPending = save(uniqueKey("club/logo"), UploadedObjectStatus.PENDING, old);
        UploadedObject oldPurging = save(uniqueKey("club/logo"), UploadedObjectStatus.PURGING, old);
        save(uniqueKey("club/logo"), UploadedObjectStatus.ACTIVE, old);
        save(uniqueKey("club/logo"), UploadedObjectStatus.PURGED, old);
        save(uniqueKey("club/logo"), UploadedObjectStatus.PENDING, recent);
        save(uniqueKey("club/logo"), UploadedObjectStatus.RELEASED, old);
        UploadedObject thirdOld = save(uniqueKey("club/logo"), UploadedObjectStatus.PENDING, old);

        Instant cutoff = now.minus(24, ChronoUnit.HOURS);
        Instant graceCutoff = Instant.now(clock); // grace 0 — claim 시각 필터가 이 케이스엔 영향이 없게
        List<UploadedObject> all = uploadedObjectRepository.findPurgeCandidates(
                List.of(UploadedObjectStatus.PENDING, UploadedObjectStatus.PURGING), cutoff, graceCutoff,
                PageRequest.of(0, 500));
        List<UploadedObject> limited = uploadedObjectRepository.findPurgeCandidates(
                List.of(UploadedObjectStatus.PENDING, UploadedObjectStatus.PURGING), cutoff, graceCutoff,
                PageRequest.of(0, 2));

        assertThat(all).extracting(UploadedObject::getId)
                .containsExactly(oldPending.getId(), oldPurging.getId(), thirdOld.getId());
        assertThat(limited).extracting(UploadedObject::getId)
                .containsExactly(oldPending.getId(), oldPurging.getId());
    }

    @Test
    @DisplayName("파기 후보 조회는 claim 시각이 graceCutoff 뒤인(유예 중) PURGING 을 빼고, 유예 경과·claim 전 행은 돌려준다")
    void excludesPurgingWithinGraceFromPurgeCandidates() {
        Instant old = now.minus(48, ChronoUnit.HOURS);
        UploadedObject pending = save(uniqueKey("club/logo"), UploadedObjectStatus.PENDING, old);
        UploadedObject withinGrace = UploadedObject.pending(uniqueKey("club/logo"), FilePurpose.LOGO, 1L, old);
        withinGrace.markPurging(now.minus(1, ChronoUnit.HOURS));
        uploadedObjectRepository.save(withinGrace);
        UploadedObject graceElapsed = UploadedObject.pending(uniqueKey("club/logo"), FilePurpose.LOGO, 1L, old);
        graceElapsed.markPurging(now.minus(25, ChronoUnit.HOURS));
        uploadedObjectRepository.save(graceElapsed);

        List<UploadedObject> candidates = uploadedObjectRepository.findPurgeCandidates(
                List.of(UploadedObjectStatus.PENDING, UploadedObjectStatus.PURGING),
                now.minus(24, ChronoUnit.HOURS), now.minus(24, ChronoUnit.HOURS), PageRequest.of(0, 500));

        assertThat(candidates).extracting(UploadedObject::getId)
                .containsExactly(pending.getId(), graceElapsed.getId());
    }

    @Test
    @DisplayName("참조 스캔은 동아리 로고·커버 URL 이 키로 끝나면 참조 있음으로 판정한다")
    void detectsClubLogoAndCoverReference() {
        String logoKey = uniqueKey("club/logo");
        String coverKey = uniqueKey("club/cover");
        Club club = Club.create("참조클럽-" + sequence.incrementAndGet(), ClubCategory.ACADEMIC, null, "설명",
                "https://files.example.com/" + logoKey);
        club.update(new Club.UpdatePayload(null, null, null, null, null, "https://files.example.com/" + coverKey,
                null, null, null, null, null, null, null, null, null, null, null, null, null, null,
                null, null, null, null, null, null, null));
        clubRepository.save(club);

        assertThat(uploadedObjectRepository.isReferenced(logoKey)).isTrue();
        assertThat(uploadedObjectRepository.isReferenced(coverKey)).isTrue();
        assertThat(uploadedObjectRepository.isReferenced(uniqueKey("club/logo"))).isFalse();
    }

    @Test
    @DisplayName("참조 스캔은 동아리 사진의 storage_key(URL 또는 키)와 공지 본문 안의 URL 을 잡는다")
    void detectsClubPhotoAndNoticeBodyReference() {
        Club club = clubRepository.save(Club.create("사진클럽-" + sequence.incrementAndGet(), ClubCategory.ACADEMIC, null, "설명", null));
        String photoUrlKey = uniqueKey("club/photo");
        String photoRawKey = uniqueKey("club/photo");
        clubPhotoRepository.save(ClubPhoto.create(club, "/files/stub/" + photoUrlKey, null, null, null, 0));
        clubPhotoRepository.save(ClubPhoto.create(club, photoRawKey, null, null, null, 1));

        String bodyKey = uniqueKey("notice/body");
        Long authorId = userRepository.save(UserFixture.unique()).getId(); // notice.author_id 는 users FK
        // 본문 이미지는 실제 저장 본문과 같이 업로드 응답의 절대 URL 로 넣는다.
        noticeRepository.save(Notice.create("제목", "요약",
                "<p>본문</p><img src=\"https://files.example.com/" + bodyKey + "\" alt=\"\"><p>끝</p>",
                "", null, NoticeCategory.GENERAL, List.of(), NoticeVisibility.PUBLIC, null,
                false, null, false, null, null, null, null, null, NoticeContentFormat.HTML, authorId));

        assertThat(uploadedObjectRepository.isReferenced(photoUrlKey)).isTrue();
        assertThat(uploadedObjectRepository.isReferenced(photoRawKey)).isTrue();
        assertThat(uploadedObjectRepository.isReferenced(bodyKey)).isTrue();
    }

    @Test
    @DisplayName("참조 스캔은 문의 첨부의 storage_key 정확 일치를 잡는다")
    void detectsFederationInquiryAttachmentReference() {
        Long authorId = userRepository.save(UserFixture.unique()).getId(); // federation_inquiry.author_id 는 users FK
        FederationInquiry inquiry = federationInquiryRepository.save(FederationInquiry.create(authorId, "제목", "내용"));
        String attachmentKey = uniqueKey("federation/inquiry");
        federationInquiryAttachmentRepository.save(FederationInquiryAttachment.create(
                inquiry, attachmentKey, "첨부 이미지 1", "image/jpeg", 1024L, 0));

        assertThat(uploadedObjectRepository.isReferenced(attachmentKey)).isTrue();
    }

    @Test
    @DisplayName("해제 후보 조회는 released_at 이 cutoff 이전인 RELEASED 만 id 오름차순으로, 상한까지 돌려준다 (uploaded_at 은 무관)")
    void findsReleasedCandidatesByReleasedAtCutoff() {
        Instant old = now.minus(25, ChronoUnit.HOURS);
        Instant recent = now.minus(1, ChronoUnit.HOURS);
        Instant longAgo = now.minus(30, ChronoUnit.DAYS);
        UploadedObject releasedOld = saveReleased(uniqueKey("club/logo"), longAgo, old);
        saveReleased(uniqueKey("club/logo"), longAgo, recent); // 오래전 업로드지만 방금 해제 — 유예 안
        save(uniqueKey("club/logo"), UploadedObjectStatus.PENDING, old); // 기존 후보 — 이 쿼리 대상 아님
        save(uniqueKey("club/logo"), UploadedObjectStatus.ACTIVE, longAgo);
        UploadedObject releasedOldSecond = saveReleased(uniqueKey("club/logo"), longAgo, old);

        Instant cutoff = now.minus(24, ChronoUnit.HOURS);
        List<UploadedObject> all = uploadedObjectRepository.findReleasedCandidates(cutoff, PageRequest.of(0, 500));
        List<UploadedObject> limited = uploadedObjectRepository.findReleasedCandidates(cutoff, PageRequest.of(0, 1));

        assertThat(all).extracting(UploadedObject::getId)
                .containsExactly(releasedOld.getId(), releasedOldSecond.getId());
        assertThat(limited).extracting(UploadedObject::getId).containsExactly(releasedOld.getId());
    }

    @Test
    @DisplayName("참조 스캔은 soft-delete 된 공지·홍보·전체 행사의 이미지를 참조로 세지 않는다")
    void ignoresSoftDeletedNoticePromotionAndGlobalEvent() {
        Long userId = userRepository.save(UserFixture.admin()).getId();
        String noticeCoverKey = uniqueKey("notice/cover");
        String bannerKey = uniqueKey("promotion/banner");
        String eventCoverKey = uniqueKey("global-event/cover");
        Notice notice = noticeRepository.save(Notice.create("제목", "요약", "<p>본문</p>",
                "https://files.example.com/" + noticeCoverKey, null, NoticeCategory.GENERAL, List.of(),
                NoticeVisibility.PUBLIC, null, false, null, false, null, null, null, null, null,
                NoticeContentFormat.HTML, userId));
        Promotion promotion = promotionRepository.save(Promotion.create(null, "배너",
                "https://files.example.com/" + bannerKey, "https://example.com", true, 1, userId,
                null, null, null, null, PromotionPalette.INK, null, null,
                PromotionRenderMode.SYSTEM_COMPOSED, null, null));
        LocalDateTime startAt = LocalDateTime.now().plusDays(7);
        GlobalEvent event = globalEventRepository.save(GlobalEvent.create("행사", "설명", startAt, startAt.plusHours(2),
                "장소", null, "https://files.example.com/" + eventCoverKey, GlobalEventCategory.FESTIVAL, userId));
        assertThat(uploadedObjectRepository.isReferenced(noticeCoverKey)).isTrue();
        assertThat(uploadedObjectRepository.isReferenced(bannerKey)).isTrue();
        assertThat(uploadedObjectRepository.isReferenced(eventCoverKey)).isTrue();

        noticeRepository.delete(notice);
        promotionRepository.delete(promotion);
        globalEventRepository.delete(event);

        assertThat(uploadedObjectRepository.isReferenced(noticeCoverKey)).isFalse();
        assertThat(uploadedObjectRepository.isReferenced(bannerKey)).isFalse();
        assertThat(uploadedObjectRepository.isReferenced(eventCoverKey)).isFalse();
    }

    @Test
    @DisplayName("참조 스캔은 soft-delete 된 사진과 폐쇄(soft-delete)된 동아리의 로고·살아 있는 사진을 참조로 세지 않는다")
    void ignoresSoftDeletedClubPhotoAndImagesOfDeletedClub() {
        String logoKey = uniqueKey("club/logo");
        String deletedPhotoKey = uniqueKey("club/photo");
        String survivingPhotoKey = uniqueKey("club/photo");
        Club club = clubRepository.save(Club.create("폐쇄클럽-" + sequence.incrementAndGet(), ClubCategory.ACADEMIC,
                null, "설명", "https://files.example.com/" + logoKey));
        ClubPhoto deletedPhoto = clubPhotoRepository.save(
                ClubPhoto.create(club, "/files/stub/" + deletedPhotoKey, null, null, null, 0));
        clubPhotoRepository.save(ClubPhoto.create(club, "/files/stub/" + survivingPhotoKey, null, null, null, 1));
        assertThat(uploadedObjectRepository.isReferenced(deletedPhotoKey)).isTrue();

        clubPhotoRepository.delete(deletedPhoto);
        assertThat(uploadedObjectRepository.isReferenced(deletedPhotoKey)).isFalse();
        assertThat(uploadedObjectRepository.isReferenced(logoKey)).isTrue();
        assertThat(uploadedObjectRepository.isReferenced(survivingPhotoKey)).isTrue();

        clubRepository.delete(club);
        assertThat(uploadedObjectRepository.isReferenced(logoKey)).isFalse();
        assertThat(uploadedObjectRepository.isReferenced(survivingPhotoKey)).isFalse();
    }

    @Test
    @DisplayName("참조 스캔은 soft-delete 된 문의 첨부와 홍보 요청의 제안 배너는 여전히 참조로 센다 (변경 없음 가드)")
    void keepsSoftDeletedAttachmentAndPromotionRequestReferenced() {
        Long userId = userRepository.save(UserFixture.unique()).getId();
        Club club = clubRepository.save(Club.create("요청클럽-" + sequence.incrementAndGet(), ClubCategory.ACADEMIC,
                null, "설명", null));
        FederationInquiry inquiry = federationInquiryRepository.save(FederationInquiry.create(userId, "제목", "내용"));
        String attachmentKey = uniqueKey("federation/inquiry");
        FederationInquiryAttachment attachment = federationInquiryAttachmentRepository.save(
                FederationInquiryAttachment.create(inquiry, attachmentKey, "첨부", "image/jpeg", 1024L, 0));
        String suggestedBannerKey = uniqueKey("promotion-request/banner");
        PromotionRequest request = promotionRequestRepository.save(PromotionRequest.create(club.getId(), userId,
                "타이틀", "설명", "https://files.example.com/" + suggestedBannerKey, "https://example.com"));

        assertThat(uploadedObjectRepository.isReferenced(attachmentKey)).isTrue();
        assertThat(uploadedObjectRepository.isReferenced(suggestedBannerKey)).isTrue();

        federationInquiryAttachmentRepository.delete(attachment);
        promotionRequestRepository.delete(request);

        assertThat(uploadedObjectRepository.isReferenced(attachmentKey)).isTrue();
        assertThat(uploadedObjectRepository.isReferenced(suggestedBannerKey)).isTrue();
    }

    @Test
    @DisplayName("참조 스캔은 동아리 로고 썸네일 URL 이 키로 끝나면 참조 있음으로, 폐쇄된 동아리의 썸네일은 참조 없음으로 판정한다")
    void detectsClubLogoThumbnailReference() {
        String logoKey = uniqueKey("club/logo");
        String thumbnailKey = uniqueKey("club/logo");
        Club club = clubRepository.save(Club.create("썸네일참조클럽-" + sequence.incrementAndGet(), ClubCategory.ACADEMIC,
                null, "설명", "https://files.example.com/" + logoKey));
        clubRepository.setLogoThumbnailUrlIfLogoUnchanged(club.getId(), "https://files.example.com/" + logoKey,
                "https://files.example.com/" + thumbnailKey);
        assertThat(uploadedObjectRepository.isReferenced(thumbnailKey)).isTrue();

        clubRepository.delete(club);

        assertThat(uploadedObjectRepository.isReferenced(thumbnailKey)).isFalse();
    }

    @Test
    @DisplayName("동아리 일정의 포스터는 일정이 살아 있는 동안만 참조로 센다")
    void clubEventPosterIsReferencedWhileAlive() {
        String storageKey = uniqueKey("global-event/cover");
        Long creatorId = userRepository.save(UserFixture.unique()).getId();
        Long clubId = clubRepository.save(ClubFixture.academic("포스터 참조 동아리")).getId();
        LocalDateTime startAt = LocalDateTime.now().plusDays(3);
        ClubEvent event = ClubEvent.create(clubId, "공연", "설명", startAt, startAt.plusHours(2), "대강당", creatorId);
        event.updatePublicSettings(true, "https://files.example.com/" + storageKey, null);
        ClubEvent savedEvent = clubEventRepository.save(event);

        assertThat(uploadedObjectRepository.isReferenced(storageKey)).isTrue();

        clubEventRepository.deleteById(savedEvent.getId());
        assertThat(uploadedObjectRepository.isReferenced(storageKey)).isFalse();
    }
}
