package com.duing.domain.clubmember.service;

import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberEventType;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.exception.ClubMemberException;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.service.dto.command.BulkUpdateClubMembersCommand;
import com.duing.domain.clubmember.service.dto.command.ClubMemberBulkAction;
import com.duing.domain.clubmember.service.dto.command.LeaveClubCommand;
import com.duing.domain.clubmember.service.dto.command.RemoveMemberCommand;
import com.duing.domain.clubmember.service.dto.command.TransferLeaderCommand;
import com.duing.domain.clubmember.service.dto.command.UpdateMemberGenerationCommand;
import com.duing.domain.clubmember.service.dto.command.UpdateMemberRoleCommand;
import com.duing.domain.clubmember.service.dto.query.BulkUpdateClubMembersResult;
import com.duing.domain.clubmember.service.dto.query.ClubMemberQuery;
import com.duing.domain.clubmember.service.dto.query.TransferLeaderQuery;
import com.duing.global.frontend.event.ClubPublicPageChangedEvent;
import jakarta.persistence.EntityManager;
import java.util.ArrayList;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.hibernate.Session;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralClubMemberCommandService implements ClubMemberCommandService {

    private static final int BULK_UPDATE_BATCH_SIZE = 50;

    private final ClubMemberRepository clubMemberRepository;
    private final ClubAuthService clubAuthService;
    private final EntityManager entityManager;
    private final ClubMemberHistoryRecorder historyRecorder;
    // 회장이 바뀌면 공개 상세의 "동아리 회장" 줄이 바뀐다 — 커밋 뒤 상세 재생성 이벤트(#1356).
    private final ApplicationEventPublisher eventPublisher;

    @Override
    @Transactional
    public void updateRole(UpdateMemberRoleCommand command) {
        clubAuthService.requireLeader(command.requesterId(), command.clubId());

        if (command.role() == ClubMemberRole.LEADER) {
            throw new ClubMemberException.InvalidRoleAssignment();
        }

        changeRole(findMembershipInClub(command.memberId(), command.clubId()), command.requesterId(), command.role());
    }

    @Override
    @Transactional
    public void updateGeneration(UpdateMemberGenerationCommand command) {
        // 기수는 권한과 무관한 표시용 메타라 운영진(LEADER/OFFICER) 공통. 역할 변경·강퇴와 달리
        // 회장 행 대상 제한(CannotModifyLeader)을 두지 않는 것도 의도된 정책이다.
        clubAuthService.requireManager(command.requesterId(), command.clubId());

        requireValidGeneration(command.generation());
        findMembershipInClub(command.memberId(), command.clubId()).changeGeneration(command.generation());
    }

    @Override
    @Transactional
    public void removeMember(RemoveMemberCommand command) {
        clubAuthService.requireLeader(command.requesterId(), command.clubId());

        remove(findMembershipInClub(command.memberId(), command.clubId()), command.requesterId());
    }

    @Override
    @Transactional
    public BulkUpdateClubMembersResult bulkUpdate(BulkUpdateClubMembersCommand command) {
        if (command.action() == ClubMemberBulkAction.CHANGE_GENERATION) {
            clubAuthService.requireManager(command.requesterId(), command.clubId());
            requireValidGeneration(command.generation());
        } else {
            clubAuthService.requireLeader(command.requesterId(), command.clubId());
        }
        // 요청자 행도 대상일 수 있다 — 권한 검사가 올린 엔티티를 비워야 잠금 조회가 최신 상태를 읽는다(transferLeader 와 같다).
        entityManager.clear();
        // 이 세션의 UPDATE 를 묶어 보낸다. 기수 변경은 DB 왕복이 부원 수만큼 늘지 않지만, 승급·강등·강퇴는 이력 INSERT 가 사람마다 한 번 남는다.
        entityManager.unwrap(Session.class).setJdbcBatchSize(BULK_UPDATE_BATCH_SIZE);

        Map<Long, ClubMember> targets = clubMemberRepository
                .findAllByClubIdAndIdInForUpdate(command.clubId(), command.memberIds()).stream()
                .collect(Collectors.toMap(ClubMember::getId, Function.identity()));

        int updated = 0;
        List<BulkUpdateClubMembersResult.Failure> failures = new ArrayList<>();
        // 입력 ID 중복은 한 번만 처리하되 순서는 유지한다.
        for (Long memberId : new LinkedHashSet<>(command.memberIds())) {
            try {
                ClubMember target = targets.get(memberId);
                if (target == null) {
                    throw new ClubMemberException.NotFound();
                }
                switch (command.action()) {
                    case PROMOTE -> changeRole(target, command.requesterId(), ClubMemberRole.OFFICER);
                    case DEMOTE -> changeRole(target, command.requesterId(), ClubMemberRole.MEMBER);
                    case CHANGE_GENERATION -> target.changeGeneration(command.generation());
                    case REMOVE -> remove(target, command.requesterId());
                }
                updated++;
            } catch (ClubMemberException ruleViolation) {
                // 규칙 검사는 변경보다 먼저 던지므로 이 부원만 그대로 남고 나머지는 커밋된다.
                failures.add(new BulkUpdateClubMembersResult.Failure(memberId, ruleViolation.getMessage()));
            }
        }
        return new BulkUpdateClubMembersResult(updated, failures);
    }

    @Override
    @Transactional
    public void leave(LeaveClubCommand command) {
        // 잠금 조회가 유일한 첫 조회다 — 회장 인계가 먼저 이 행을 잡았다면 커밋 뒤의 역할(LEADER)로 재읽혀
        // 아래 검사가 409 로 막는다. 무잠금으로 읽으면 @SQLDelete 가 인계 커밋 위에 그대로 적용돼 회장이 공석이 된다(#1138).
        ClubMember membership = clubMemberRepository
                .findByClubIdAndUserIdForUpdate(command.clubId(), command.requesterId())
                .orElseThrow(ClubMemberException.NotFound::new);

        if (membership.getRole() == ClubMemberRole.LEADER) {
            throw new ClubMemberException.LeaderCannotLeave();
        }

        ClubMemberRole previousRole = membership.getRole();
        historyRecorder.record(
                command.clubId(), command.requesterId(), command.requesterId(),
                ClubMemberEventType.LEFT, previousRole, null, null);
        clubMemberRepository.delete(membership);
    }

    @Override
    @Transactional
    public TransferLeaderQuery transferLeader(TransferLeaderCommand command) {
        ClubMember requesterMembership = clubAuthService.requireLeader(
                command.requesterId(), command.clubId());

        // requireLeader 가 영속성 컨텍스트에 올린 엔티티를 1차 캐시에서 비워야
        // 이어지는 PESSIMISTIC_WRITE 가 최신 DB 상태(다른 트랜잭션의 커밋 결과)를 가져온다.
        entityManager.clear();

        // 동시 인계 경합을 막기 위해 두 행 모두 PESSIMISTIC_WRITE 로 잠근다.
        ClubMember currentLeader = clubMemberRepository.findByIdForUpdate(requesterMembership.getId())
                .orElseThrow(ClubMemberException.NotFound::new);
        ClubMember target = clubMemberRepository.findByIdForUpdate(command.memberId())
                .orElseThrow(ClubMemberException.NotFound::new);

        // 잠금 획득 후 재검증: 다른 트랜잭션이 먼저 인계를 끝낸 경우 본 요청자는 더 이상 LEADER 가 아니다.
        if (currentLeader.getRole() != ClubMemberRole.LEADER) {
            throw new ClubMemberException.ConcurrentTransferDetected();
        }
        // 탈퇴 계정의 잔존 행이 대상이면 아래 응답 변환이 이름을 읽다 프록시 초기화에 실패해 500 이 된다.
        // 잠금 쿼리에 조인을 넣으면 users 행까지 잠겨 잠금 범위가 넓어지므로, 운영 명령 3경로와 같은
        // 조회로 생존만 따로 확인하고 대상 부적합으로 함께 거절한다.
        boolean targetUserAlive = clubMemberRepository
                .findByClubIdAndIdWithUser(command.clubId(), command.memberId())
                .isPresent();
        // 동아리 범위·역할 요건을 먼저 본다 — 위 조회는 동아리 조건도 함께 걸어서, 순서를 바꾸면
        // 타 동아리 대상까지 아래 404 로 빨려 들어가 기존 계약이 바뀐다.
        if (!target.getClub().getId().equals(command.clubId())
                || target.getRole() == ClubMemberRole.LEADER) {
            throw new ClubMemberException.TransferTargetInvalid();
        }
        if (!targetUserAlive) {
            // 역할 요건 위반이 아니라 대상이 사라진 것이다 — 나머지 세 경로와 같은 404 로 맞춰야
            // 운영진이 받는 안내가 "목록을 새로고침하라"로 읽힌다.
            throw new ClubMemberException.NotFound();
        }

        ClubMemberRole previousTargetRole = target.getRole();

        currentLeader.changeRole(ClubMemberRole.OFFICER);
        target.changeRole(ClubMemberRole.LEADER);

        historyRecorder.record(
                command.clubId(), currentLeader.getUser().getId(), command.requesterId(),
                ClubMemberEventType.LEADER_TRANSFERRED,
                ClubMemberRole.LEADER, ClubMemberRole.OFFICER, null);
        historyRecorder.record(
                command.clubId(), target.getUser().getId(), command.requesterId(),
                ClubMemberEventType.LEADER_TRANSFERRED,
                previousTargetRole, ClubMemberRole.LEADER, null);
        eventPublisher.publishEvent(new ClubPublicPageChangedEvent(command.clubId()));

        return new TransferLeaderQuery(
                ClubMemberQuery.from(currentLeader),
                ClubMemberQuery.from(target)
        );
    }

    @Override
    @Transactional
    public void removeAllOnClubClosure(Long clubId, Long actorUserId, String reason) {
        List<ClubMember> members = clubMemberRepository.findAllByClubIdForUpdate(clubId);
        for (ClubMember member : members) {
            historyRecorder.record(
                    clubId, member.getUser().getId(), actorUserId,
                    ClubMemberEventType.REMOVED, member.getRole(), null, reason);
        }
        clubMemberRepository.deleteAll(members);
    }

    @Override
    @Transactional
    public void leaveAllOnWithdrawal(Long userId) {
        // 잠금 조회가 유일한 첫 조회다(id 순) — 회장 인계·승계·지정이 먼저 잡은 행은 커밋 뒤 역할로 재읽힌다(#1138).
        List<ClubMember> memberships = clubMemberRepository.findAllByUserIdForUpdate(userId);
        for (ClubMember membership : memberships) {
            // withdraw 의 선검사는 club_member 잠금 전이라 창을 못 닫는다(빠른 실패용). 잠금 조회 뒤의 이 검사가
            // 인계·승계·지정과의 경합을 닫는다 — LEADER 로 재읽히면 409.
            if (membership.getRole() == ClubMemberRole.LEADER) {
                throw new ClubMemberException.LeaderCannotLeave();
            }
            historyRecorder.record(
                    membership.getClub().getId(), userId, userId,
                    ClubMemberEventType.LEFT, membership.getRole(), null, "회원 탈퇴");
        }
        // @SQLDelete → 행은 deleted_at 으로 남아 가입 이력이 보존된다. 행 자체엔 PII 가 없어(user_id·club_id·role)
        // 잔존해도 무방하고, 물리 파기가 필요해지면 PiiRetentionJob 을 확장한다(현재 잡은 club_member 를 다루지 않는다).
        clubMemberRepository.deleteAll(memberships);
    }

    private void changeRole(ClubMember target, Long requesterId, ClubMemberRole newRole) {
        if (target.getUser().getId().equals(requesterId)) {
            throw new ClubMemberException.CannotChangeOwnRole();
        }
        if (target.getRole() == ClubMemberRole.LEADER) {
            throw new ClubMemberException.CannotModifyLeader();
        }
        // 응답을 받지 못해 다시 보낸 요청이 같은 역할로의 변경 이력을 한 번 더 남기지 않게 한다.
        if (target.getRole() == newRole) {
            return;
        }

        ClubMemberRole previousRole = target.getRole();
        target.changeRole(newRole);

        historyRecorder.record(
                target.getClub().getId(), target.getUser().getId(), requesterId,
                ClubMemberEventType.ROLE_CHANGED,
                previousRole, newRole, null);
    }

    private void remove(ClubMember target, Long requesterId) {
        if (target.getUser().getId().equals(requesterId)) {
            throw new ClubMemberException.CannotRemoveSelf();
        }
        if (target.getRole() == ClubMemberRole.LEADER) {
            throw new ClubMemberException.CannotModifyLeader();
        }

        historyRecorder.record(
                target.getClub().getId(), target.getUser().getId(), requesterId,
                ClubMemberEventType.REMOVED, target.getRole(), null, null);
        clubMemberRepository.delete(target);
    }

    private void requireValidGeneration(Integer generation) {
        // use_generation 은 표시 제어 전용 — 저장 게이트가 아니므로 검사하지 않고 항상 저장한다.
        if (generation != null && generation < 1) {
            throw new ClubMemberException.InvalidGeneration();
        }
    }

    /**
     * 운영 명령(역할 변경·기수 변경·강퇴)의 대상 조회. 계정 탈퇴는 이제 멤버십도 함께 soft-delete 하지만
     * (leaveAllOnWithdrawal), 그 전환 이전 탈퇴자의 잔존 행과 탈퇴·명령이 겹치는 경합 창은 남으므로
     * findById 대신 원본 연락처 조회와 같은 경로를 써서 탈퇴 회원 행은 404 로 수렴시킨다(#753).
     */
    private ClubMember findMembershipInClub(Long memberId, Long clubId) {
        return clubMemberRepository.findByClubIdAndIdWithUser(clubId, memberId)
                .orElseThrow(ClubMemberException.NotFound::new);
    }
}
