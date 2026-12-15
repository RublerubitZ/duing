package com.duing.domain.club.service;

import com.duing.domain.application.service.ApplicationService;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.exception.ClubException;
import com.duing.domain.club.photo.repository.ClubPhotoRepository;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.dto.command.CloseClubCommand;
import com.duing.domain.clubaudit.entity.ClubAuditEvent;
import com.duing.domain.clubaudit.repository.ClubAuditEventRepository;
import com.duing.domain.clubevent.service.ClubEventService;
import com.duing.domain.clubmember.service.ClubMemberCommandService;
import com.duing.domain.clubmember.service.LeaderSuccessionService;
import com.duing.domain.favorite.service.ClubFavoriteService;
import com.duing.domain.interview.service.InterviewRoundService;
import com.duing.domain.joincode.service.JoinCodeService;
import com.duing.domain.promotion.service.PromotionRequestService;
import com.duing.domain.promotion.service.PromotionService;
import com.duing.domain.recruitment.service.RecruitmentService;
import com.duing.global.file.UploadedObjectService;
import com.duing.global.monitoring.event.ClubClosedEvent;
import jakarta.persistence.EntityManager;
import java.util.ArrayList;
import java.util.List;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralClubClosureService implements ClubClosureService {

    private final ClubRepository clubRepository;
    private final ClubAuditEventRepository clubAuditEventRepository;
    private final ClubMemberCommandService clubMemberCommandService;
    private final LeaderSuccessionService leaderSuccessionService;
    private final RecruitmentService recruitmentService;
    private final JoinCodeService joinCodeService;
    private final ApplicationService applicationService;
    private final InterviewRoundService interviewRoundService;
    private final PromotionService promotionService;
    private final PromotionRequestService promotionRequestService;
    private final ClubEventService clubEventService;
    private final ClubFavoriteService clubFavoriteService;
    private final EntityManager entityManager;
    private final ApplicationEventPublisher eventPublisher;
    private final ClubPhotoRepository clubPhotoRepository;
    private final UploadedObjectService uploadedObjectService;

    // 등록 신청 취소의 감사 사유 — 총동연 폐쇄와 같은 CLUB_CLOSED 행으로 남고 행위자가 신청자다.
    private static final String REGISTRATION_CANCEL_REASON = "등록 신청 취소";

    @Override
    @Transactional
    public void close(CloseClubCommand command) {
        Long clubId = command.clubId();
        Long actorAdminUserId = command.actorUserId();
        String reason = command.closureReason();

        // 폐쇄·상태변경 동시 요청이 같은 행을 직렬화하도록 잠금 (stale 검증 방지)
        Club club = clubRepository.findByIdForUpdate(clubId)
                .orElseThrow(ClubException.ClubNotFoundException::new);
        club.validateClosable();
        // 폐쇄 감사 — 폐쇄와 같은 트랜잭션이라 아래 어느 단계가 실패해도 함께 롤백된다(폐쇄 없는 CLUB_CLOSED 행은 없다).
        // flush()/clear() 앞이라 영속성 컨텍스트가 살아 있고, soft-delete 여도 club 행은 남아 FK 가 성립한다(스펙 §2.1).
        clubAuditEventRepository.save(ClubAuditEvent.clubClosed(clubId, actorAdminUserId, reason));
        // 아래 entityManager.clear() 로 detached 되기 전에 읽어 둔다.
        String clubName = club.getName();
        closeAndCascade(club, actorAdminUserId, reason);

        // 운영 Slack 알림 — soft-delete 까지 커밋된 뒤에만 간다(폐쇄 사유는 싣지 않는다).
        eventPublisher.publishEvent(new ClubClosedEvent(clubId, clubName, actorAdminUserId));
    }

    @Override
    @Transactional
    public void cancelRegistration(Long clubId, Long requesterUserId) {
        // 호출자(신청 서비스)가 users → club 순으로 이미 잠갔다 — 같은 트랜잭션의 재잠금이라 기다리지 않는다.
        Club club = clubRepository.findByIdForUpdate(clubId)
                .orElseThrow(ClubException.ClubNotFoundException::new);
        if (club.getStatus() != ClubStatus.PENDING_APPROVAL && club.getStatus() != ClubStatus.REJECTED) {
            // 호출자가 같은 잠금 아래에서 상태를 먼저 갈라 409 로 끝낸다 — 여기 닿으면 호출 순서 버그다.
            throw new IllegalStateException(
                    "등록 신청 취소는 승인 대기·반려 동아리만 할 수 있습니다. 현재 상태: " + club.getStatus());
        }
        // 기존 close 와 validateClosable 은 그대로 둔다 — 총동연 '삭제'로 승인 대기 동아리를 닫는 길을 새로 열지 않는다.
        clubAuditEventRepository.save(ClubAuditEvent.clubClosed(clubId, requesterUserId, REGISTRATION_CANCEL_REASON));
        closeAndCascade(club, requesterUserId, REGISTRATION_CANCEL_REASON);
        // 학생 취소는 운영 사건이 아니라 Slack 폐쇄 알림(ClubClosedEvent)을 보내지 않는다.
    }

    /**
     * 폐쇄와 등록 신청 취소가 함께 쓰는 연쇄 정리 — 멤버십·위임, 모집 체인, 홍보·이벤트·즐겨찾기, 동아리 soft delete, 이미지 해제.
     * 끝에서 영속성 컨텍스트를 비우므로(flush·clear) 함께 저장할 변경은 부르기 전에 하고, 이 뒤에 쓰는 엔티티는 다시 읽는다.
     */
    private void closeAndCascade(Club club, Long actorUserId, String reason) {
        Long clubId = club.getId();
        // 폐쇄된 동아리의 로고·커버·살아 있는 사진은 더는 어디서도 서빙되지 않는다 — clear() 전에 URL 을 모아 두고
        // soft-delete 뒤 해제한다(#1153). findByClubId 는 @SQLRestriction 으로 살아 있는 사진만 돌려준다.
        List<String> imageUrlsToRelease = new ArrayList<>();
        imageUrlsToRelease.add(club.getLogoUrl());
        // 로고 썸네일(V133)도 같이 해제한다 — 원본 URL 과 같은(원본을 그대로 쓴) 경우는 release 가 키 집합으로 묶어 한 번만 다룬다.
        imageUrlsToRelease.add(club.getLogoThumbnailUrl());
        imageUrlsToRelease.add(club.getCoverUrl());
        clubPhotoRepository.findByClubId(clubId).forEach(photo -> imageUrlsToRelease.add(photo.getStorageKey()));

        // 1. 멤버십 · 위임
        clubMemberCommandService.removeAllOnClubClosure(clubId, actorUserId, reason);
        leaderSuccessionService.cancelPendingOnClubClosure(clubId, actorUserId, reason);

        // 2. 모집 → 가입 링크 → 지원 → 면접 (모집 id 체인)
        // 모집의 soft-delete 는 지원/면접 cascade 가 모집을 참조해 처리할 수 있도록 가장 마지막에 한다.
        // (먼저 삭제하면 @SQLRestriction 으로 모집이 가려져 cascade 가 누락된다.)
        List<Long> recruitmentIds = recruitmentService.closeAllOnClubClosure(clubId, actorUserId);
        // 이미 배포된 가입 링크는 회수할 수 없으므로 폐쇄가 서버에서 끊어야 한다 — 폐기하지 않으면
        // 죽은 동아리로 학생이 계속 유입된다(#869).
        //
        // ⚠ 잠금 순서: 이 트랜잭션은 club → club_join_code 순으로 잠근다. 학생의 가입 요청 생성도 같은 순서로 잠그므로(#905)
        // 겹치면 요청이 club 잠금에서 기다렸다가 폐기된 링크·비 ACTIVE 상태를 보고 409 로 끝난다. 순서를 되돌리면 폐쇄가
        // 요청의 코드 행 뒤에서 대기하는 사이 폐쇄 중인 동아리로 요청이 접수된다 — Hibernate 의 PESSIMISTIC_WRITE 는 PG 에서
        // FOR NO KEY UPDATE 라 FK 의 KEY SHARE 와 충돌하지 않아 교착까지는 가지 않지만, 잠금 모드가 FOR UPDATE 로 바뀌는 순간 진짜 교착이 된다
        // (가드: RecruitmentRowLockModeTest).
        joinCodeService.revokeActiveOnClubClosure(clubId, recruitmentIds, actorUserId);
        applicationService.rejectActiveOnClubClosure(recruitmentIds, actorUserId);
        interviewRoundService.softDeleteAllOnClubClosure(recruitmentIds);
        recruitmentService.softDeleteAllOnClubClosure(recruitmentIds);

        // 3. 홍보 · 이벤트 · 즐겨찾기
        promotionService.removeAllOnClubClosure(clubId);
        promotionRequestService.rejectPendingOnClubClosure(clubId, actorUserId, reason);
        clubEventService.removeAllOnClubClosure(clubId);
        clubFavoriteService.removeAllOnClubClosure(clubId);

        // 4. 동아리 soft-delete
        // Hibernate CHECK_ON_FLUSH 이 단계 2·3 에서 로드된 Recruitment 등의 club 프록시가
        // "DELETED" 상태의 Club 을 참조한다고 판단해 TransientObjectException 을 던지는 것을
        // 방지하기 위해 flush 로 변경분을 먼저 기록한 뒤 session 을 clear 한다.
        entityManager.flush();
        entityManager.clear();
        Club clubToDelete = clubRepository.getReferenceById(clubId);
        clubRepository.delete(clubToDelete);
        uploadedObjectService.release(imageUrlsToRelease.toArray(String[]::new));
    }
}
