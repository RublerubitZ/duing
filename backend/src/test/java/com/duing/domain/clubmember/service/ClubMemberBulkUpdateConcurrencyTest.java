package com.duing.domain.clubmember.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.service.dto.command.AssignLeaderByAdminCommand;
import com.duing.domain.clubmember.service.dto.command.BulkUpdateClubMembersCommand;
import com.duing.domain.clubmember.service.dto.command.ClubMemberBulkAction;
import com.duing.domain.clubmember.service.dto.query.BulkUpdateClubMembersResult;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.util.ReflectionTestUtils;
import org.springframework.transaction.support.TransactionTemplate;

/** 부원 일괄 처리끼리, 그리고 회장 인계·회장 강제 지정·동아리 폐쇄와 겹칠 때 교착 없이 직렬화되고 먼저 커밋된 변경을 덮어쓰지 않는지 본다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubMemberBulkUpdateConcurrencyTest extends IntegrationTestBase {

    private static final int ROUNDS = 15;

    @Autowired ClubMemberCommandService clubMemberCommandService;
    @Autowired AdminLeaderAssignmentService adminLeaderAssignmentService;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());
    private final ExecutorService threads = Executors.newFixedThreadPool(2);

    private Club club;

    @BeforeEach
    void setUp() {
        Club created = Club.create("일괄경합동아리-" + sequence.getAndIncrement(),
                ClubCategory.ACADEMIC, "분과", "설명", null);
        ReflectionTestUtils.setField(created, "status", ClubStatus.ACTIVE);
        club = clubRepository.save(created);
    }

    @AfterEach
    void shutDownThreads() {
        threads.shutdownNow();
    }

    @Test
    @DisplayName("두 운영진이 같은 부원들을 서로 반대 순서로 골라 동시에 기수를 바꿔도 교착 없이 둘 다 처리되고 기수가 섞이지 않는다")
    void concurrentBulkUpdatesInOppositeOrderDoNotDeadlock() throws Exception {
        ClubMember leader = clubMemberRepository.save(ClubMember.asLeader(club, saveUser()));
        ClubMember officer = clubMemberRepository.save(ClubMember.of(club, saveUser(), ClubMemberRole.OFFICER));
        List<Long> memberIds = IntStream.range(0, 30)
                .mapToObj(index -> clubMemberRepository.save(ClubMember.asMember(club, saveUser())).getId())
                .toList();

        for (int round = 1; round <= ROUNDS; round++) {
            int leaderGeneration = round * 2;
            int officerGeneration = round * 2 + 1;
            CountDownLatch startGate = new CountDownLatch(1);
            Future<BulkUpdateClubMembersResult> byLeader = threads.submit(() -> {
                startGate.await();
                return changeGeneration(leader, memberIds, leaderGeneration);
            });
            Future<BulkUpdateClubMembersResult> byOfficer = threads.submit(() -> {
                startGate.await();
                return changeGeneration(officer, memberIds.reversed(), officerGeneration);
            });
            startGate.countDown();

            assertThat(byLeader.get(20, TimeUnit.SECONDS).updated()).isEqualTo(30);
            assertThat(byOfficer.get(20, TimeUnit.SECONDS).updated()).isEqualTo(30);
            assertThat(jdbcTemplate.queryForList(
                    "SELECT DISTINCT generation FROM club_member WHERE club_id = ? AND role = 'MEMBER'",
                    Integer.class, club.getId()))
                    .as("나중에 커밋한 쪽 하나로 통일된다").hasSize(1)
                    .first().isIn(leaderGeneration, officerGeneration);
        }
    }

    @Test
    @DisplayName("먼저 강퇴된 부원을 승급하려던 일괄 요청은 그 부원만 실패하고, 강퇴가 되살아나거나 승급 이력이 남지 않는다")
    void promoteWaitingOnRemovalDoesNotReviveRemovedMember() throws Exception {
        ClubMember leader = clubMemberRepository.save(ClubMember.asLeader(club, saveUser()));
        ClubMember removed = clubMemberRepository.save(ClubMember.asMember(club, saveUser()));
        ClubMember remaining = clubMemberRepository.save(ClubMember.asMember(club, saveUser()));

        CountDownLatch removalLocked = new CountDownLatch(1);
        Future<?> removal = threads.submit(() -> transactionTemplate.executeWithoutResult(status -> {
            clubMemberCommandService.bulkUpdate(new BulkUpdateClubMembersCommand(club.getId(),
                    List.of(removed.getId()), leader.getUser().getId(), ClubMemberBulkAction.REMOVE, null));
            removalLocked.countDown();
            awaitBlockedLocks(1);
        }));
        Future<BulkUpdateClubMembersResult> promotion = threads.submit(() -> {
            removalLocked.await();
            return clubMemberCommandService.bulkUpdate(new BulkUpdateClubMembersCommand(club.getId(),
                    List.of(removed.getId(), remaining.getId()), leader.getUser().getId(),
                    ClubMemberBulkAction.PROMOTE, null));
        });
        removal.get(20, TimeUnit.SECONDS);
        BulkUpdateClubMembersResult promotionResult = promotion.get(20, TimeUnit.SECONDS);

        assertThat(promotionResult.updated()).isEqualTo(1);
        assertThat(promotionResult.failures()).extracting(BulkUpdateClubMembersResult.Failure::memberId)
                .containsExactly(removed.getId());
        assertThat(jdbcTemplate.queryForObject(
                "SELECT role FROM club_member WHERE id = ? AND deleted_at IS NOT NULL", String.class, removed.getId()))
                .isEqualTo("MEMBER");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member_history WHERE target_user_id = ? AND event_type = 'ROLE_CHANGED'",
                Integer.class, removed.getUser().getId())).isZero();
    }

    @Test
    @DisplayName("회장 인계와 회장이 낀 기수 일괄 변경이 겹쳐도 교착 없이 둘 다 끝나고, 인계된 역할을 옛 값으로 되돌리지 않는다")
    void generationChangeWaitingOnTransferKeepsTransferredRoles() throws Exception {
        // 후임의 id 가 회장보다 작은 경우 — id 순으로만 잠그면 인계(회장 → 후임)와 서로 기다려 교착한다.
        ClubMember successor = clubMemberRepository.save(ClubMember.asMember(club, saveUser()));
        ClubMember leader = clubMemberRepository.save(ClubMember.asLeader(club, saveUser()));
        assertThat(successor.getId()).isLessThan(leader.getId());

        CountDownLatch leaderLocked = new CountDownLatch(1);
        Future<?> transfer = threads.submit(() -> transactionTemplate.executeWithoutResult(status -> {
            // transferLeader 와 같은 잠금 순서. 서비스 메서드는 두 잠금 사이를 붙잡을 수 없어 잠금·역할 교환만 재현한다.
            ClubMember lockedLeader = clubMemberRepository.findByIdForUpdate(leader.getId()).orElseThrow();
            leaderLocked.countDown();
            awaitBlockedLocks(1);
            ClubMember lockedSuccessor = clubMemberRepository.findByIdForUpdate(successor.getId()).orElseThrow();
            lockedLeader.changeRole(ClubMemberRole.OFFICER);
            clubMemberRepository.flush();
            lockedSuccessor.changeRole(ClubMemberRole.LEADER);
        }));
        Future<BulkUpdateClubMembersResult> generationChange = threads.submit(() -> {
            leaderLocked.await();
            return changeGeneration(leader, List.of(successor.getId(), leader.getId()), 9);
        });
        transfer.get(20, TimeUnit.SECONDS);

        assertThat(generationChange.get(20, TimeUnit.SECONDS).updated()).isEqualTo(2);
        ClubMember formerLeader = clubMemberRepository.findById(leader.getId()).orElseThrow();
        ClubMember newLeader = clubMemberRepository.findById(successor.getId()).orElseThrow();
        assertThat(formerLeader.getRole()).isEqualTo(ClubMemberRole.OFFICER);
        assertThat(newLeader.getRole()).isEqualTo(ClubMemberRole.LEADER);
        assertThat(List.of(formerLeader, newLeader)).extracting(ClubMember::getGeneration).containsOnly(9);
    }

    @Test
    @DisplayName("회장이 낀 기수 일괄 변경과 총동연의 회장 강제 지정이 겹쳐도 교착 없이 둘 다 끝난다")
    void adminAssignmentWaitingOnGenerationChangeDoesNotDeadlock() throws Exception {
        ClubMember leader = clubMemberRepository.save(ClubMember.asLeader(club, saveUser()));
        ClubMember candidate = clubMemberRepository.save(ClubMember.asMember(club, saveUser()));

        overlapOnLockedRow(leader,
                () -> changeGeneration(leader, List.of(candidate.getId(), leader.getId()), 9),
                () -> {
                    adminLeaderAssignmentService.assign(new AssignLeaderByAdminCommand(
                            club.getId(), candidate.getUser().getId(), saveUser().getId(), "회장 잠적"));
                    return null;
                });

        ClubMember formerLeader = clubMemberRepository.findById(leader.getId()).orElseThrow();
        ClubMember newLeader = clubMemberRepository.findById(candidate.getId()).orElseThrow();
        assertThat(formerLeader.getRole()).isEqualTo(ClubMemberRole.MEMBER);
        assertThat(newLeader.getRole()).isEqualTo(ClubMemberRole.LEADER);
        assertThat(List.of(formerLeader, newLeader)).extracting(ClubMember::getGeneration).containsOnly(9);
    }

    @Test
    @DisplayName("일괄 강퇴와 동아리 폐쇄가 겹쳐도 교착 없이 둘 다 끝나고, 강퇴 이력이 사람마다 한 번만 남는다")
    void closureWaitingOnBulkRemovalDoesNotDeadlock() throws Exception {
        // 부원의 id 가 임원보다 작은 경우 — 폐쇄가 역할순(임원 → 부원)으로 잠그면 일괄 처리(id 순)와 서로 기다려 교착한다.
        ClubMember leader = clubMemberRepository.save(ClubMember.asLeader(club, saveUser()));
        ClubMember member = clubMemberRepository.save(ClubMember.asMember(club, saveUser()));
        ClubMember officer = clubMemberRepository.save(ClubMember.of(club, saveUser(), ClubMemberRole.OFFICER));
        assertThat(member.getId()).isLessThan(officer.getId());

        overlapOnLockedRow(member,
                () -> clubMemberCommandService.bulkUpdate(new BulkUpdateClubMembersCommand(club.getId(),
                        List.of(member.getId(), officer.getId()), leader.getUser().getId(),
                        ClubMemberBulkAction.REMOVE, null)),
                () -> {
                    clubMemberCommandService.removeAllOnClubClosure(club.getId(), leader.getUser().getId(), "폐쇄");
                    return null;
                });

        assertThat(clubMemberRepository.countActiveByClubId(club.getId())).isZero();
        assertThat(jdbcTemplate.queryForList(
                "SELECT target_user_id FROM club_member_history WHERE club_id = ? AND event_type = 'REMOVED'",
                Long.class, club.getId()))
                .containsExactlyInAnyOrder(
                        leader.getUser().getId(), member.getUser().getId(), officer.getUser().getId());
    }

    /** 한 행을 쥔 채 두 작업을 차례로 줄 세운 뒤 놓는다 — 잠금 순서가 서로 다르면 여기서 반드시 교착한다. */
    private void overlapOnLockedRow(ClubMember lockedFirst, Callable<?> first, Callable<?> second) throws Exception {
        List<Future<?>> overlapped = new ArrayList<>();
        transactionTemplate.executeWithoutResult(status -> {
            clubMemberRepository.findByIdForUpdate(lockedFirst.getId()).orElseThrow();
            overlapped.add(threads.submit(first));
            awaitBlockedLocks(1);
            overlapped.add(threads.submit(second));
            awaitBlockedLocks(2);
        });
        for (Future<?> each : overlapped) {
            each.get(20, TimeUnit.SECONDS);
        }
    }

    private BulkUpdateClubMembersResult changeGeneration(ClubMember requester, List<Long> memberIds, int generation) {
        return clubMemberCommandService.bulkUpdate(new BulkUpdateClubMembersCommand(club.getId(), memberIds,
                requester.getUser().getId(), ClubMemberBulkAction.CHANGE_GENERATION, generation));
    }

    private void awaitBlockedLocks(int expected) {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            Integer blocked = jdbcTemplate.queryForObject(
                    "SELECT COUNT(*) FROM pg_locks WHERE NOT granted", Integer.class);
            if (blocked != null && blocked >= expected) {
                return;
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException("잠금 대기 폴링이 중단되었다.", interrupted);
            }
        }
        throw new IllegalStateException("경쟁 요청이 제한 시간 안에 잠금 대기에 진입하지 않았다.");
    }

    private User saveUser() {
        return userRepository.save(UserFixture.unique());
    }
}
