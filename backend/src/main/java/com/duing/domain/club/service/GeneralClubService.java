package com.duing.domain.club.service;

import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.entity.ContactVisibility;
import com.duing.domain.club.exception.ClubException;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.dto.command.CreateClubCommand;
import com.duing.domain.club.service.dto.command.UpdateClubCommand;
import com.duing.domain.club.service.dto.command.UpdateClubCentralClubCommand;
import com.duing.domain.club.service.dto.command.UpdateClubFacilitySecuredTimeTargetCommand;
import com.duing.domain.club.service.dto.command.UpdateClubStatusCommand;
import com.duing.domain.club.photo.repository.ClubPhotoRepository;
import com.duing.domain.clubaudit.entity.ClubAuditEvent;
import com.duing.domain.clubaudit.repository.ClubAuditEventRepository;
import com.duing.domain.clubaudit.support.AuditDetailJson;
import com.duing.domain.club.service.dto.query.AdminClubSearchCondition;
import com.duing.domain.club.service.dto.query.AdminClubSummaryQuery;
import com.duing.domain.club.service.dto.query.ClubDetailQuery;
import com.duing.domain.club.service.dto.query.ClubPhotoQuery;
import com.duing.domain.club.service.dto.query.ClubSearchCondition;
import com.duing.domain.club.service.dto.query.ClubStatsQuery;
import com.duing.domain.club.service.dto.query.ClubSummaryQuery;
import com.duing.domain.club.service.dto.query.ClubViewer;
import com.duing.domain.club.thumbnail.event.ClubLogoChangedEvent;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.repository.OperatorActivityRow;
import com.duing.domain.clubmember.service.ClubAuthService;
import com.duing.domain.recruitment.entity.RecruitmentDisplayStatus;
import com.duing.domain.recruitment.repository.ClubActiveRecruitmentRow;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.recruitment.service.RecruitmentService;
import com.duing.domain.recruitment.service.dto.query.StudentRecruitmentProjection;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.exception.UserException;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.config.PublicApiCacheConfig;
import com.duing.global.exception.PostgresConstraintViolations;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.UploadedObjectService;
import com.duing.global.file.exception.FileException;
import com.duing.global.frontend.event.ClubPublicPageChangedEvent;
import com.duing.global.monitoring.event.ClubCreatedEvent;
import com.duing.global.monitoring.event.ClubStatusChangedEvent;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import java.util.Objects;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralClubService implements ClubService {

    // V109 partial unique. (name) WHERE deleted_at IS NULL.
    private static final String CLUB_NAME_UNIQUE_CONSTRAINT = "uk_club_name_active";

    private final ClubRepository clubRepository;
    private final ClubAuditEventRepository clubAuditEventRepository;
    private final ClubVisibilityPolicy clubVisibilityPolicy;
    private final UserRepository userRepository;
    private final ClubMemberRepository clubMemberRepository;
    private final ClubPhotoRepository clubPhotoRepository;
    private final ClubAuthService clubAuthService;
    private final RecruitmentRepository recruitmentRepository;
    private final RecruitmentService recruitmentService;
    private final ApplicationRepository applicationRepository;
    // 모집 표시 상태(today) 판정용 — KST(seoulClock) 기준.
    private final Clock clock;
    // 운영 Slack 알림·프론트 상세 재생성용 이벤트 발행 — 커밋 후(AFTER_COMMIT) 비동기로 소비된다(global/monitoring·global/frontend).
    private final ApplicationEventPublisher eventPublisher;
    // 업로드 객체 추적(#791) — 로고·커버 URL 을 저장하는 쓰기 메서드에서 활성화한다.
    private final UploadedObjectService uploadedObjectService;

    @Override
    @Transactional
    public Long create(CreateClubCommand createClubCommand) {
        if (clubRepository.existsByName(createClubCommand.name())) {
            throw new ClubException.DuplicateClubNameException();
        }
        User leader = userRepository.findById(createClubCommand.leaderId())
                .orElseThrow(UserException.UserNotFoundException::new);

        String division = createClubCommand.division() == null ? null : createClubCommand.division().strip();
        if (division != null && division.isEmpty()) division = null;
        Club club = Club.create(
                createClubCommand.name(),
                createClubCommand.category(),
                division,
                createClubCommand.description(),
                createClubCommand.logoUrl(),
                createClubCommand.centralClub(),
                createClubCommand.college(),
                createClubCommand.department(),
                createClubCommand.tagline()
        );
        Club savedClub;
        try {
            savedClub = clubRepository.save(club);
            clubRepository.flush();
        } catch (DataIntegrityViolationException racedInsertion) {
            if (!PostgresConstraintViolations.isUniqueViolationOf(racedInsertion, CLUB_NAME_UNIQUE_CONSTRAINT)) {
                throw racedInsertion;
            }
            // 동시 등록이 선조회를 함께 통과한 경합 — 사전 검사와 같은 409 로 표면화한다.
            throw new ClubException.DuplicateClubNameException();
        }

        uploadedObjectService.activate(createClubCommand.logoUrl());
        if (savedClub.getLogoUrl() != null) {
            // 썸네일은 커밋 뒤 전용 실행기가 만든다(스펙 §4.3). 등록 커맨드에는 행위자 id 가 없어 추적 행 업로더는 시스템 표식이다.
            eventPublisher.publishEvent(new ClubLogoChangedEvent(savedClub.getId(), savedClub.getLogoUrl(), null));
        }

        // 동아리 생성과 동시에 designated leader 를 ClubMember(LEADER) 로 자동 등록.
        clubMemberRepository.save(ClubMember.asLeader(savedClub, leader));

        eventPublisher.publishEvent(new ClubCreatedEvent(savedClub.getId(), savedClub.getName(), leader.getId()));
        return savedClub.getId();
    }

    /**
     * 공개 목록 조회 — 응답이 요청자와 무관하므로(찜 필터 제외) 결과를 짧게 공유 캐시한다.
     * 캐시 키는 검색 조건 + 페이지 전체 + 조회 시점의 KST 시간대라, 쿼리 파라미터가 하나라도 다르거나
     * 정각을 넘기면 다른 엔트리가 된다 — 시간대마다 바뀌는 추천순 셔플을 정각 직후에 직전 시간대 순서로
     * 돌려주지 않는다(PublicApiCacheConfig#clubSearchCacheKeyGenerator).
     * 찜 필터(favoriteUserId != null)는 사용자별 결과이므로 캐시에서 읽지도, 쓰지도 않는다 —
     * 컨트롤러가 같은 이유로 no-store 를 내려보내는 것과 같은 경계다.
     * 캐시 히트 1회당 count·목록·대표모집 3개 쿼리가 사라진다.
     * 같은 키의 동시 miss 는 로더(이 메서드 본문) 1회로 병합된다 — 엔트리 만료 순간에 몰린 요청이
     * 전부 DB 로 가던 스탬피드를 막는다.
     */
    @Override
    @Cacheable(cacheNames = PublicApiCacheConfig.CLUB_SEARCH_CACHE,
            keyGenerator = PublicApiCacheConfig.CLUB_SEARCH_KEY_GENERATOR,
            condition = "#condition.favoriteUserId() == null", sync = true)
    public Page<ClubSummaryQuery> search(ClubSearchCondition condition, Pageable pageable) {
        Page<ClubSummaryQuery> clubPage = clubRepository.findByCondition(condition, pageable);
        List<ClubSummaryQuery> summaries = clubPage.getContent();
        if (summaries.isEmpty()) {
            return clubPage;
        }

        List<Long> clubIds = summaries.stream().map(ClubSummaryQuery::id).toList();
        LocalDate today = LocalDate.now(clock);
        Map<Long, ClubActiveRecruitmentRow> representativeByClubId =
                recruitmentRepository.findRepresentativeByClubIds(clubIds, today);

        return clubPage.map(summary -> {
            ClubActiveRecruitmentRow row = representativeByClubId.get(summary.id());
            if (row == null) {
                return summary;
            }
            RecruitmentDisplayStatus displayStatus = RecruitmentDisplayStatus.resolve(
                    row.status(), row.startDate(), row.endDate(), today);
            return summary.withActiveRecruitment(new ClubSummaryQuery.ActiveRecruitmentSummary(
                    row.recruitmentId(), displayStatus, row.startDate(), row.endDate()));
        });
    }

    @Override
    public ClubStatsQuery getStats() {
        return clubRepository.countStats();
    }

    @Override
    public Page<AdminClubSummaryQuery> searchForAdmin(AdminClubSearchCondition condition, Pageable pageable) {
        Page<AdminClubSummaryQuery> clubPage = clubRepository.findByAdminCondition(condition, pageable);
        // 신호 화면의 운영진 접속은 이 페이지 동아리만 한 번에 읽는다 — 빈 페이지로 부르면 IN () 오류다.
        // 운영진이 없는 동아리는 행이 없어 null 로 남는다(동아리 신호 스펙 §7).
        if (condition.signal() == null || clubPage.isEmpty()) {
            return clubPage;
        }
        Map<Long, Instant> operatorsLastActiveAtByClubId = clubMemberRepository
                .findOperatorActivityByClubIds(clubPage.getContent().stream().map(AdminClubSummaryQuery::id).toList())
                .stream()
                .filter(operatorActivity -> operatorActivity.lastActiveAt() != null)
                .collect(Collectors.toMap(OperatorActivityRow::getClubId, OperatorActivityRow::lastActiveAt));
        return clubPage.map(summary -> summary.signalDetail() == null
                ? summary
                : summary.withSignalDetail(summary.signalDetail()
                        .withOperatorsLastActiveAt(operatorsLastActiveAtByClubId.get(summary.id()))));
    }

    @Override
    public ClubDetailQuery getById(Long clubId, ClubViewer viewer) {
        Club club = clubRepository.findById(clubId)
                .orElseThrow(ClubException.ClubNotFoundException::new);
        return toDetailQuery(club, viewer);
    }

    @Override
    public ClubDetailQuery getActiveById(Long clubId, ClubViewer viewer) {
        Club club = clubRepository.findById(clubId)
                .orElseThrow(ClubException.ClubNotFoundException::new);
        clubVisibilityPolicy.requirePubliclyVisible(club);
        return toDetailQuery(club, viewer);
    }

    private ClubDetailQuery toDetailQuery(Club club, ClubViewer viewer) {
        Long clubId = club.getId();
        List<ClubPhotoQuery> photos = clubPhotoRepository.findByClubIdOrderByDisplayOrderAsc(clubId)
                .stream()
                .map(ClubPhotoQuery::from)
                .toList();

        LocalDate today = LocalDate.now(clock);
        // 목록 카드와 같은 대표 모집 선정 규칙을 쓴다 — 진행 중인 모집이 없으면 가장 최근 마감 모집을
        // 내려보낸다. 목록이 "모집마감" 칩을 띄우는데 상세는 "현재 모집 없음"이라 답하던 불일치를
        // 없애기 위해서다(#895). 화면은 마감 상태를 이미 표시할 줄 알고, 지원 버튼은 표기 축
        // (displayStatus) 판정이라 마감 모집에서 열리지 않는다.
        StudentRecruitmentProjection representativeRecruitment = recruitmentRepository
                .findRepresentativeByClubId(clubId, today)
                .map(representative -> {
                    Integer applicantCount = representative.showApplicantCount()
                            ? (int) applicationRepository.countByRecruitmentId(representative.id())
                            : null;
                    return StudentRecruitmentProjection.from(representative, today, applicantCount);
                })
                .orElse(null);

        return clubMemberRepository.findFirstByClubIdAndRole(clubId, ClubMemberRole.LEADER)
                .map(leader -> ClubDetailQuery.of(
                        club, leader.getUser().getId(), leader.getUser().getName(),
                        resolveContactPhone(club, leader.getUser().getPhone(), viewer),
                        photos, representativeRecruitment))
                .orElseGet(() -> ClubDetailQuery.of(
                        club, null, null, null, photos, representativeRecruitment));
    }

    /**
     * 대표 연락처 게이트 (§5.3) — PUBLIC=전체, LOGGED_IN_ONLY=로그인, PRIVATE=해당 동아리 임원만.
     * ADMIN 과 임원은 편집 화면 표시용으로 정책 무관 상시 노출. 임원 여부 조회는 PRIVATE+로그인일 때만 발생.
     */
    private String resolveContactPhone(Club club, String leaderPhone, ClubViewer viewer) {
        if (viewer.admin()) return leaderPhone;
        ContactVisibility visibility = club.getContactVisibility();
        if (visibility == ContactVisibility.PUBLIC) return leaderPhone;
        if (viewer.userId() == null) return null;
        if (visibility == ContactVisibility.LOGGED_IN_ONLY) return leaderPhone;
        boolean clubStaff = clubMemberRepository.findByClubIdAndUserId(club.getId(), viewer.userId())
                .map(ClubMember::canManageClub)
                .orElse(false);
        return clubStaff ? leaderPhone : null;
    }

    @Override
    @Transactional
    public void update(UpdateClubCommand updateClubCommand) {
        // 프로필 보완 게이트(D6) — 재심사 보완(PENDING_APPROVAL·REJECTED)을 허용해야 하므로 운영 행위 게이트를 쓰지 않는다.
        clubAuthService.requireEditableClubManager(updateClubCommand.requesterId(), updateClubCommand.clubId());
        applyProfileUpdate(updateClubCommand, true);
    }

    @Override
    @Transactional
    public void updateAsAdmin(UpdateClubCommand updateClubCommand) {
        // 총동연(ADMIN) 수정 — 웹 계층 @PreAuthorize("hasRole('ADMIN')") 가 권한을 이미 검증한다.
        // 리더 멤버십·동아리 상태 게이트 없이 조회 가능한(soft-delete 되지 않은) 모든 상태의 동아리를 수정한다.
        applyProfileUpdate(updateClubCommand, false);
    }

    private void applyProfileUpdate(UpdateClubCommand updateClubCommand, boolean byClubManager) {
        // 잠그고 읽는다 — 잠그지 않으면 전 컬럼 UPDATE 가 그사이 커밋된 승인·운영 중단·폐쇄(status·deleted_at)를 옛 값으로 덮는다.
        // 이 트랜잭션의 첫 동아리 엔티티 조회여야 한다(먼저 읽어 두면 잠금 조회가 1차 캐시의 옛 엔티티를 돌려준다).
        Club club = clubRepository.findByIdForUpdate(updateClubCommand.clubId())
                .orElseThrow(ClubException.ClubNotFoundException::new);

        String newName = updateClubCommand.name();
        if (newName != null && !newName.equals(club.getName())
                && clubRepository.existsByName(newName)) {
            throw new ClubException.DuplicateClubNameException();
        }

        String previousLogoUrl = club.getLogoUrl();
        String previousCoverUrl = club.getCoverUrl();
        club.update(updateClubCommand.toPayload());
        try {
            // UPDATE 를 지금 내보내 개명 경합을 이 자리에서 분류한다 — 커밋 시점 flush 로 미루면
            // 이 catch 밖(커밋 예외 경유 500)으로 새어 나간다.
            clubRepository.flush();
        } catch (DataIntegrityViolationException racedRename) {
            if (!PostgresConstraintViolations.isUniqueViolationOf(racedRename, CLUB_NAME_UNIQUE_CONSTRAINT)) {
                throw racedRename;
            }
            throw new ClubException.DuplicateClubNameException();
        }
        // 개명 경합 분류(flush try/catch) 뒤에 활성화 — 활성화 잠금 조회가 flush 를 유발해도 409 분류를 가로채지 않는다.
        if (byClubManager && (club.getStatus() == ClubStatus.PENDING_APPROVAL || club.getStatus() == ClubStatus.REJECTED)) {
            activateOwnChangedImages(updateClubCommand.requesterId(), previousLogoUrl, previousCoverUrl, club);
        } else {
            uploadedObjectService.activate(updateClubCommand.logoUrl(), updateClubCommand.coverUrl());
        }
        // 교체·비우기로 빠진 옛 로고·커버는 해제(#1153) — 새 값을 먼저 확정한 뒤.
        uploadedObjectService.releaseIfReplaced(previousLogoUrl, club.getLogoUrl());
        uploadedObjectService.releaseIfReplaced(previousCoverUrl, club.getCoverUrl());
        if (!Objects.equals(previousLogoUrl, club.getLogoUrl())) {
            // 썸네일은 엔티티 저장이 쓰지 않는 컬럼(updatable=false)이라 SQL 로 비운다 — 옛 썸네일이 새 로고 옆에 남지 않게.
            // 현재 값을 SQL 로 다시 읽는 이유: 엔티티의 썸네일은 동아리를 읽은 시점 값이다. 이 메서드는 동아리를 잠그고 읽으므로
            // 그 뒤로는 생성기의 조건부 갱신이 들어오지 못하지만(커밋 뒤 재평가에서 logo_url 불일치 → 0건), 바깥 트랜잭션이 엔티티를
            // 먼저 읽어 둔 경우에는 그 뒤 생성기가 반영·커밋한 썸네일이 엔티티에 없다 — 그것까지 해제한다. 여기 추가 방어는 필요 없다.
            // 썸네일이 원본 URL 과 같았던(원본을 그대로 쓴) 경우는 위 로고 해제가 이미 다뤘으므로 같은 키를 두 번 다루지 않는다.
            String currentLogoThumbnailUrl = clubRepository.findLogoThumbnailUrlById(club.getId());
            clubRepository.clearLogoThumbnailUrl(club.getId());
            if (currentLogoThumbnailUrl != null && !currentLogoThumbnailUrl.equals(previousLogoUrl)) {
                uploadedObjectService.release(currentLogoThumbnailUrl);
            }
            if (club.getLogoUrl() != null) {
                // 새 로고의 썸네일은 커밋 뒤 전용 실행기가 만든다(스펙 §4.3).
                eventPublisher.publishEvent(new ClubLogoChangedEvent(
                        club.getId(), club.getLogoUrl(), updateClubCommand.requesterId()));
            }
        }
        // 공개 상세 재생성(#1356) — 리더 수정·총동연 수정이 모두 이 지점을 지난다(로고·커버·태그·연락처 공개 범위 포함).
        eventPublisher.publishEvent(new ClubPublicPageChangedEvent(club.getId()));
    }

    /**
     * 승인 전 동아리의 회장은 등록 신청만 한 학생일 수 있다 — 바꾼 로고·커버는 등록 신청과 같이 본인이 그 목적으로 올린 이미지만
     * 받는다. 외부 주소면 심사 화면을 연 총동연 브라우저가 그 서버로 요청을 보낸다. 그대로 다시 보낸 값(총동연이 올린 로고 등)은 보지 않는다.
     */
    private void activateOwnChangedImages(Long requesterId, String previousLogoUrl, String previousCoverUrl, Club club) {
        String changedLogoUrl = changedImageUrl(previousLogoUrl, club.getLogoUrl());
        String changedCoverUrl = changedImageUrl(previousCoverUrl, club.getCoverUrl());
        if ((changedLogoUrl != null && !uploadedObjectService.isUploadFor(FilePurpose.LOGO, changedLogoUrl))
                || (changedCoverUrl != null && !uploadedObjectService.isUploadFor(FilePurpose.COVER, changedCoverUrl))) {
            throw new FileException.UploadNotOwnedException();
        }
        uploadedObjectService.activateOwnedBy(requesterId, changedLogoUrl, changedCoverUrl);
    }

    private static String changedImageUrl(String previousUrl, String currentUrl) {
        return currentUrl == null || currentUrl.isBlank() || currentUrl.equals(previousUrl) ? null : currentUrl;
    }

    @Override
    @Transactional
    public void updateStatus(UpdateClubStatusCommand updateClubStatusCommand) {
        // 폐쇄·상태변경 동시 요청이 같은 행을 직렬화하도록 잠금 (stale 검증 방지)
        Club club = clubRepository.findByIdForUpdate(updateClubStatusCommand.clubId())
                .orElseThrow(ClubException.ClubNotFoundException::new);
        ClubStatus previousStatus = club.getStatus();
        ClubStatus nextStatus = updateClubStatusCommand.status();
        club.changeStatus(
                nextStatus,
                updateClubStatusCommand.rejectionReason(),
                updateClubStatusCommand.actorUserId()
        );
        // 상태 전이 감사 — 엔티티의 rejection_reason 은 다음 전이에서 덮어써지므로 이력은 이 행이 맡는다.
        // 거절 사유는 REJECTED 로의 전이에만 싣고, 그 외 전이는 null 이다(스펙 §2.1).
        clubAuditEventRepository.save(ClubAuditEvent.clubStatusChanged(
                club.getId(),
                updateClubStatusCommand.actorUserId(),
                nextStatus == ClubStatus.REJECTED ? updateClubStatusCommand.rejectionReason() : null,
                AuditDetailJson.of(Map.of("from", previousStatus.name(), "to", nextStatus.name()))));
        // 운영 Slack 알림 — 전이가 검증을 통과한 뒤에만(거절 사유는 싣지 않는다).
        // 같은 발행을 신청 도메인의 동기 리스너(ClubRegistrationReviewRecorder)가 받아 심사 시각(명단 보관기간 기준)을 기록하므로 조건 없이, 이 트랜잭션 안에서 발행해야 한다.
        eventPublisher.publishEvent(new ClubStatusChangedEvent(
                club.getId(), club.getName(), previousStatus, nextStatus,
                updateClubStatusCommand.actorUserId()));
        if (nextStatus == ClubStatus.INACTIVE) {
            // 운영 중단 = 신규 모집 활동 정지. OPEN 모집을 일괄 마감해 공개 표면·알림에 남지 않게 한다 (스펙 Part A).
            recruitmentService.closeAllOnClubDeactivation(club.getId(), updateClubStatusCommand.actorUserId());
        }
    }

    @Override
    @Transactional
    public void updateCentralClub(UpdateClubCentralClubCommand command) {
        // 잠그고 읽는다 — 전 컬럼 UPDATE 가 그사이 커밋된 상태 변경·폐쇄를 옛 값으로 덮지 않게(applyProfileUpdate 와 같다, 첫 조회여야 한다).
        Club club = clubRepository.findByIdForUpdate(command.clubId())
                .orElseThrow(ClubException.ClubNotFoundException::new);
        club.changeCentralClub(command.centralClub());
        // 중앙동아리 배지·소속 표기가 바뀐다 — 공개 상세 재생성(#1356).
        eventPublisher.publishEvent(new ClubPublicPageChangedEvent(club.getId()));
    }

    @Override
    @Transactional
    public void updateFacilitySecuredTimeTarget(UpdateClubFacilitySecuredTimeTargetCommand command) {
        // 잠그고 읽는다 — 전 컬럼 UPDATE 가 그사이 커밋된 상태 변경·폐쇄를 옛 값으로 덮지 않게(applyProfileUpdate 와 같다, 첫 조회여야 한다).
        Club club = clubRepository.findByIdForUpdate(command.clubId())
                .orElseThrow(ClubException.ClubNotFoundException::new);
        boolean before = club.isFacilitySecuredTimeTarget();
        if (before == command.facilitySecuredTimeTarget()) {
            return; // no-op 은 감사를 남기지 않는다(멱등 재요청이 감사 스트림을 오염시키지 않게).
        }
        club.changeFacilitySecuredTimeTarget(command.facilitySecuredTimeTarget());
        // 감사는 변이와 같은 트랜잭션 — 분류는 조회 시점 파생이라 이 커밋 즉시 기존 크롤 행에도 반영된다.
        clubAuditEventRepository.save(ClubAuditEvent.securedTargetChanged(club.getId(), command.actorUserId(),
                AuditDetailJson.of(Map.of(
                        "before", before, "after", command.facilitySecuredTimeTarget()))));
    }
}
