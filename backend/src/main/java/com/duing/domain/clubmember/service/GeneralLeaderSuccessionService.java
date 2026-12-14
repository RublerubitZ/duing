package com.duing.domain.clubmember.service;

import com.duing.domain.club.entity.Club;
import com.duing.domain.club.exception.ClubException;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberEventType;
import com.duing.domain.clubmember.entity.ClubMemberHistory;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.entity.LeaderSuccessionRequest;
import com.duing.domain.clubmember.entity.SuccessionStatus;
import com.duing.domain.clubmember.exception.ClubMemberException;
import com.duing.domain.clubmember.repository.ClubMemberHistoryRepository;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.repository.LeaderSuccessionRequestRepository;
import com.duing.domain.clubmember.service.dto.command.CreateSuccessionCommand;
import com.duing.domain.clubmember.service.dto.command.ProcessSuccessionCommand;
import com.duing.domain.clubmember.service.dto.query.ClubMemberHistoryAdminQuery;
import com.duing.domain.clubmember.service.dto.query.SuccessionAdminSearchCondition;
import com.duing.domain.clubmember.service.dto.query.SuccessionRequestAdminDetailQuery;
import com.duing.domain.clubmember.service.dto.query.SuccessionRequestAdminSummaryQuery;
import com.duing.domain.clubmember.service.dto.query.SuccessionRequestMyLatestQuery;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.constant.AdminLabels;
import com.duing.global.exception.PostgresConstraintViolations;
import com.duing.global.frontend.event.ClubPublicPageChangedEvent;
import com.duing.global.web.PageRequestGuard;
import com.duing.global.web.SortWhitelist;
import jakarta.persistence.EntityManager;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.Stream;
import lombok.RequiredArgsConstructor;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralLeaderSuccessionService implements LeaderSuccessionService {

    // 클라이언트 sort 는 파생 쿼리의 ORDER BY 에 덧붙으므로, 허용 목록 밖 속성은 SortWhitelist 가 400 으로 거부한다
    // (응답에 없는 컬럼 정렬·오류 쿼리 차단). 고정 정렬(OrderByCreatedAtDesc)이 앞에 오므로 createdAt 을 보내도
    // 순서는 바뀌지 않는다 — 허용 값은 기존 클라이언트 호환용으로만 남긴다.
    private static final Set<String> ALLOWED_MEMBER_HISTORY_SORT = Set.of("createdAt");

    private final LeaderSuccessionRequestRepository requestRepository;
    private final ClubMemberRepository clubMemberRepository;
    private final ClubAuthService clubAuthService;
    private final ClubRepository clubRepository;
    private final ClubMemberHistoryRepository historyRepository;
    private final UserRepository userRepository;
    private final ClubMemberHistoryRecorder historyRecorder;
    private final EntityManager entityManager;
    // 승인으로 회장이 바뀌면 공개 상세의 "동아리 회장" 줄이 바뀐다 — 커밋 뒤 상세 재생성 이벤트(#1356).
    private final ApplicationEventPublisher eventPublisher;

    @Override
    @Transactional
    public Long create(CreateSuccessionCommand command) {
        // 운영 행위 게이트(Part C · D5) — 승계 요청은 멤버 관리 운영 행위이므로 ClubAuthService 단일
        // 진입점을 태운다. requireOfficer 가 OFFICER 역할과 동아리 ACTIVE 상태를 함께 보장한다
        // (비 ACTIVE 는 403). 클럽 미존재·비멤버·비-OFFICER 직접 판정(404/400)은 게이트의
        // NotAMember/AccessDenied(403) 로 통일된다 — ClubAuthService 의 가드 응답 일관성 하드닝과 동일한 계약.
        clubAuthService.requireOfficer(command.requesterUserId(), command.clubId());
        requestRepository.findByClubIdAndStatus(command.clubId(), SuccessionStatus.PENDING)
                .ifPresent(existing -> { throw new ClubMemberException.DuplicatePendingSuccession(); });

        try {
            return requestRepository.save(LeaderSuccessionRequest.create(
                    command.clubId(), command.requesterUserId(), command.reason()
            )).getId();
        } catch (DataIntegrityViolationException race) {
            if (PostgresConstraintViolations.isDataException(race)) {
                // 저장할 수 없는 입력(SQLState 22)은 경합이 아니다 — 전역 처리기의 400 으로 보낸다(#1860).
                throw race;
            }
            throw new ClubMemberException.DuplicatePendingSuccession();
        }
    }

    @Override
    @Transactional
    public void process(ProcessSuccessionCommand command) {
        LeaderSuccessionRequest preview = requestRepository.findById(command.requestId())
                .orElseThrow(ClubMemberException.SuccessionRequestNotFound::new);

        if (command.status() == SuccessionStatus.REJECTED) {
            preview.process(command.handlerAdminId(), SuccessionStatus.REJECTED, command.actionNote());
            // REJECTED 경로는 락도 재조회도 없어 stale entity 의 in-memory terminal 체크만으로 UPDATE 를 쏜다.
            // 다른 운영진이 먼저 APPROVED 처리해 club_member 권한을 이전한 뒤 이 REJECTED UPDATE 가
            // status='REJECTED' 로 덮어쓰면 정합성이 깨진다. @Version 기반 OptimisticLock 충돌을
            // 현재 트랜잭션 안에서 잡아 도메인 예외(409) 로 변환한다.
            try {
                requestRepository.flush();
            } catch (ObjectOptimisticLockingFailureException concurrentProcess) {
                throw new ClubMemberException.ConcurrentSuccessionUpdateException();
            }
            return;
        }

        // findByIdForUpdate 가 최신 DB 상태를 가져오도록 1차 캐시 비우기 (transferLeader 패턴 동일).
        Long requestId = preview.getId();
        Long clubId = preview.getClubId();
        Long requesterUserId = preview.getRequesterUserId();
        entityManager.clear();

        LeaderSuccessionRequest request = requestRepository.findByIdForUpdate(requestId)
                .orElseThrow(ClubMemberException.SuccessionRequestNotFound::new);

        ClubMember currentLeader = clubMemberRepository
                .findByClubIdAndRoleForUpdate(clubId, ClubMemberRole.LEADER)
                .orElseThrow(ClubMemberException.SuccessionLeaderAbsent::new);
        ClubMember requesterMember = clubMemberRepository
                .findByClubIdAndUserIdForUpdate(clubId, requesterUserId)
                .orElseThrow(ClubMemberException.SuccessionRequesterNoLongerOfficer::new);

        if (requesterMember.getRole() != ClubMemberRole.OFFICER) {
            throw new ClubMemberException.SuccessionRequesterNoLongerOfficer();
        }
        // 요청과 승인 사이에 요청자가 탈퇴하면 계정만 지워지고 멤버십 행은 남는다. 위 잠금 조회는
        // 명시 HQL 이라 그 잔존 행도 잡히고, 그대로 승격하면 로그인 불가한 유령 회장이 생기면서
        // 현직 회장은 강등된다 — 파생 쿼리로 계정 생존을 확인해 자격 상실로 처리한다.
        if (clubMemberRepository.findByClubIdAndUserId(clubId, requesterUserId).isEmpty()) {
            throw new ClubMemberException.SuccessionRequesterNoLongerOfficer();
        }

        currentLeader.changeRole(ClubMemberRole.MEMBER);
        requesterMember.changeRole(ClubMemberRole.LEADER);

        historyRecorder.record(
                clubId, currentLeader.getUser().getId(), command.handlerAdminId(),
                ClubMemberEventType.SUCCESSION_APPROVED,
                ClubMemberRole.LEADER, ClubMemberRole.MEMBER, command.actionNote());
        historyRecorder.record(
                clubId, requesterMember.getUser().getId(), command.handlerAdminId(),
                ClubMemberEventType.SUCCESSION_APPROVED,
                ClubMemberRole.OFFICER, ClubMemberRole.LEADER, command.actionNote());

        request.process(command.handlerAdminId(), SuccessionStatus.APPROVED, command.actionNote());

        // APPROVED 경로도 @Version 보호 대상이 되도록 마무리 flush + 좁은 catch.
        // PESSIMISTIC_WRITE 가 1차 방어이고 OptimisticLock 은 2차 안전망 — 새 진입 경로가
        // 추가되거나 락 범위 밖에서 request 가 갱신되는 케이스에서도 정합성을 보장한다.
        try {
            requestRepository.flush();
        } catch (ObjectOptimisticLockingFailureException concurrentProcess) {
            throw new ClubMemberException.ConcurrentSuccessionUpdateException();
        }
        // 거절(REJECTED)은 위에서 이미 반환했다 — 회장이 바뀐 승인만 발행한다.
        eventPublisher.publishEvent(new ClubPublicPageChangedEvent(clubId));
    }

    @Override
    public LeaderSuccessionRequest getById(Long requestId) {
        return requestRepository.findById(requestId)
                .orElseThrow(ClubMemberException.SuccessionRequestNotFound::new);
    }

    @Override
    public Optional<SuccessionRequestMyLatestQuery> findMyLatest(Long clubId, Long currentUserId) {
        // 요청자는 승인되면 LEADER 가 되므로 OFFICER 가 아니라 운영진 게이트로 받는다. 공개 범위는 요청자 본인 —
        // 다른 운영진의 요청은 쿼리 조건(requesterUserId)에서 걸러져 403 이 아니라 null 이 된다.
        clubAuthService.requireManager(currentUserId, clubId);
        return requestRepository.findFirstByClubIdAndRequesterUserIdOrderByIdDesc(clubId, currentUserId)
                .map(SuccessionRequestMyLatestQuery::from);
    }

    @Override
    public Page<SuccessionRequestAdminSummaryQuery> listForAdmin(
            SuccessionAdminSearchCondition condition, Pageable pageable
    ) {
        Page<LeaderSuccessionRequest> page = requestRepository.searchForAdmin(condition, pageable);

        // 페이지 내 clubId / requesterUserId 를 한 번에 조회해 N+1 회피
        List<Long> clubIds = page.stream()
                .map(LeaderSuccessionRequest::getClubId)
                .distinct()
                .collect(Collectors.toList());
        List<Long> requesterUserIds = page.stream()
                .map(LeaderSuccessionRequest::getRequesterUserId)
                .distinct()
                .collect(Collectors.toList());

        Map<Long, String> clubNameById = clubRepository.findAllById(clubIds).stream()
                .collect(Collectors.toMap(Club::getId, Club::getName));
        Map<Long, String> userNameById = userRepository.findAllById(requesterUserIds).stream()
                .collect(Collectors.toMap(User::getId, User::getName));

        return page.map(request -> {
            String clubName = clubNameById.getOrDefault(request.getClubId(), AdminLabels.DELETED);
            String requesterName = userNameById.getOrDefault(
                    request.getRequesterUserId(), AdminLabels.DELETED);
            SuccessionRequestAdminSummaryQuery.UserRef requesterRef =
                    new SuccessionRequestAdminSummaryQuery.UserRef(
                            request.getRequesterUserId(), requesterName);
            return SuccessionRequestAdminSummaryQuery.of(request, clubName, requesterRef);
        });
    }

    @Override
    public SuccessionRequestAdminDetailQuery getDetailForAdmin(Long requestId) {
        LeaderSuccessionRequest request = requestRepository.findById(requestId)
                .orElseThrow(ClubMemberException.SuccessionRequestNotFound::new);

        // 동아리 참조 — 삭제된 경우 DELETED 라벨로 대체
        SuccessionRequestAdminDetailQuery.ClubRef clubRef = clubRepository.findById(request.getClubId())
                .map(club -> new SuccessionRequestAdminDetailQuery.ClubRef(club.getId(), club.getName()))
                .orElse(new SuccessionRequestAdminDetailQuery.ClubRef(
                        request.getClubId(), AdminLabels.DELETED));

        // 요청자 참조 — 삭제된 경우 null 처리
        SuccessionRequestAdminDetailQuery.UserRef requesterRef =
                userRepository.findById(request.getRequesterUserId())
                        .map(user -> new SuccessionRequestAdminDetailQuery.UserRef(
                                user.getId(), user.getName()))
                        .orElse(null);

        // 현재 회장 참조 — 존재하지 않으면 null (회장 공석 가능)
        SuccessionRequestAdminDetailQuery.UserRef currentLeaderRef =
                clubMemberRepository.findFirstByClubIdAndRole(request.getClubId(), ClubMemberRole.LEADER)
                        .map(member -> new SuccessionRequestAdminDetailQuery.UserRef(
                                member.getUser().getId(), member.getUser().getName()))
                        .orElse(null);

        // 처리자 참조 — 미처리이거나 처리자가 삭제된 경우 null
        SuccessionRequestAdminDetailQuery.UserRef handlerRef = null;
        if (request.getHandledBy() != null) {
            handlerRef = userRepository.findById(request.getHandledBy())
                    .map(user -> new SuccessionRequestAdminDetailQuery.UserRef(
                            user.getId(), user.getName()))
                    .orElse(null);
        }

        return SuccessionRequestAdminDetailQuery.of(
                request, clubRef, requesterRef, currentLeaderRef, handlerRef);
    }

    @Override
    @Transactional
    public void cancelPendingOnClubClosure(Long clubId, Long actorAdminId, String reason) {
        requestRepository.findByClubIdAndStatus(clubId, SuccessionStatus.PENDING)
                .ifPresent(request -> request.process(actorAdminId, SuccessionStatus.REJECTED, reason));
    }

    @Override
    public Page<ClubMemberHistoryAdminQuery> listMemberHistoryForAdmin(
            Long clubId, Pageable pageable
    ) {
        // 동아리가 존재하지 않으면 ClubNotFoundException(404) — PR3-2 에서 NotFound → ClubNotFoundException 변경
        if (!clubRepository.existsById(clubId)) {
            throw new ClubException.ClubNotFoundException();
        }
        SortWhitelist.assertAllowed(pageable.getSort(), ALLOWED_MEMBER_HISTORY_SORT);
        PageRequestGuard.assertOffsetWithinInt(pageable);

        Page<ClubMemberHistory> page =
                historyRepository.findByClubIdOrderByCreatedAtDesc(clubId, pageable);

        // 페이지 내 targetUserId / actorUserId 를 한 번에 조회해 N+1 회피
        Set<Long> userIds = page.stream()
                .flatMap(history -> Stream.of(history.getTargetUserId(), history.getActorUserId()))
                .collect(Collectors.toSet());
        Map<Long, String> userNameById = userRepository.findAllById(userIds).stream()
                .collect(Collectors.toMap(User::getId, User::getName));

        return page.map(history -> {
            ClubMemberHistoryAdminQuery.UserRef targetRef = new ClubMemberHistoryAdminQuery.UserRef(
                    history.getTargetUserId(),
                    userNameById.getOrDefault(history.getTargetUserId(), AdminLabels.DELETED));
            ClubMemberHistoryAdminQuery.UserRef actorRef = new ClubMemberHistoryAdminQuery.UserRef(
                    history.getActorUserId(),
                    userNameById.getOrDefault(history.getActorUserId(), AdminLabels.DELETED));
            return new ClubMemberHistoryAdminQuery(
                    history.getId(), history.getEventType(), targetRef, actorRef,
                    history.getFromRole(), history.getToRole(),
                    history.getReason(), history.getCreatedAt());
        });
    }
}
