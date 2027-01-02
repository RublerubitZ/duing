package com.duing.domain.clubmember.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.tuple;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberEventType;
import com.duing.domain.clubmember.entity.ClubMemberHistory;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.exception.ClubMemberException;
import com.duing.domain.clubmember.repository.ClubMemberHistoryRepository;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubmember.service.dto.command.BulkUpdateClubMembersCommand;
import com.duing.domain.clubmember.service.dto.command.ClubMemberBulkAction;
import com.duing.domain.clubmember.service.dto.query.BulkUpdateClubMembersResult;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import jakarta.persistence.EntityManagerFactory;
import java.util.List;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.IntStream;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.security.access.AccessDeniedException;
import org.springframework.test.util.ReflectionTestUtils;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubMemberBulkUpdateServiceTest extends IntegrationTestBase {

    private static final String NOT_FOUND_REASON = "동아리 멤버를 찾을 수 없습니다.";

    @Autowired ClubMemberCommandService clubMemberCommandService;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired ClubMemberHistoryRepository historyRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired EntityManagerFactory entityManagerFactory;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    private Club club;
    private ClubMember leader;
    private ClubMember officer;
    private ClubMember firstMember;
    private ClubMember secondMember;

    @BeforeEach
    void setUp() {
        club = saveActiveClub();
        leader = clubMemberRepository.save(ClubMember.asLeader(club, saveUser()));
        officer = clubMemberRepository.save(ClubMember.of(club, saveUser(), ClubMemberRole.OFFICER));
        firstMember = clubMemberRepository.save(ClubMember.asMember(club, saveUser()));
        secondMember = clubMemberRepository.save(ClubMember.asMember(club, saveUser()));
    }

    @Test
    @DisplayName("회장이 여러 부원을 한 번에 승급하면 모두 임원이 되고 사람마다 역할 변경 이력이 남는다")
    void promoteRecordsHistoryPerMember() {
        BulkUpdateClubMembersResult result =
                bulkUpdate(leader, ClubMemberBulkAction.PROMOTE, null, firstMember, secondMember);

        assertThat(result.updated()).isEqualTo(2);
        assertThat(result.failures()).isEmpty();
        assertThat(roleOf(firstMember)).isEqualTo(ClubMemberRole.OFFICER);
        assertThat(roleOf(secondMember)).isEqualTo(ClubMemberRole.OFFICER);
        assertThat(historyRepository.findAll())
                .extracting(ClubMemberHistory::getClubId, ClubMemberHistory::getTargetUserId,
                        ClubMemberHistory::getActorUserId, ClubMemberHistory::getEventType,
                        ClubMemberHistory::getFromRole, ClubMemberHistory::getToRole)
                .containsExactlyInAnyOrder(
                        tuple(club.getId(), userIdOf(firstMember), userIdOf(leader),
                                ClubMemberEventType.ROLE_CHANGED, ClubMemberRole.MEMBER, ClubMemberRole.OFFICER),
                        tuple(club.getId(), userIdOf(secondMember), userIdOf(leader),
                                ClubMemberEventType.ROLE_CHANGED, ClubMemberRole.MEMBER, ClubMemberRole.OFFICER));
    }

    @Test
    @DisplayName("회장이 임원을 일괄 강등하면 부원이 되고 이전 역할이 이력에 남는다")
    void demoteRecordsPreviousRole() {
        BulkUpdateClubMembersResult result = bulkUpdate(leader, ClubMemberBulkAction.DEMOTE, null, officer);

        assertThat(result.updated()).isEqualTo(1);
        assertThat(roleOf(officer)).isEqualTo(ClubMemberRole.MEMBER);
        assertThat(historyRepository.findAll())
                .extracting(ClubMemberHistory::getFromRole, ClubMemberHistory::getToRole)
                .containsExactly(tuple(ClubMemberRole.OFFICER, ClubMemberRole.MEMBER));
    }

    @Test
    @DisplayName("응답을 받지 못해 같은 승급을 다시 보내도 처리로 답하고 이력은 한 번만 남는다")
    void repeatedPromotionDoesNotDuplicateHistory() {
        bulkUpdate(leader, ClubMemberBulkAction.PROMOTE, null, firstMember);

        BulkUpdateClubMembersResult repeated = bulkUpdate(leader, ClubMemberBulkAction.PROMOTE, null, firstMember);

        assertThat(repeated.updated()).isEqualTo(1);
        assertThat(repeated.failures()).isEmpty();
        assertThat(roleOf(firstMember)).isEqualTo(ClubMemberRole.OFFICER);
        assertThat(historyRepository.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("임원도 기수를 일괄 변경할 수 있고 회장·본인 행도 바뀌며 역할 이력은 남지 않는다")
    void officerChangesGenerationIncludingLeaderAndSelf() {
        BulkUpdateClubMembersResult result =
                bulkUpdate(officer, ClubMemberBulkAction.CHANGE_GENERATION, 7, leader, officer, firstMember);

        assertThat(result.updated()).isEqualTo(3);
        assertThat(result.failures()).isEmpty();
        assertThat(List.of(leader, officer, firstMember))
                .extracting(member -> clubMemberRepository.findById(member.getId()).orElseThrow().getGeneration())
                .containsOnly(7);
        assertThat(clubMemberRepository.findById(secondMember.getId()).orElseThrow().getGeneration()).isNull();
        assertThat(historyRepository.count()).isZero();
    }

    @Test
    @DisplayName("회장이 여러 부원을 한 번에 강퇴하면 멤버십 행은 남긴 채 명단에서 빠지고 사람마다 강퇴 이력이 남는다")
    void removeSoftDeletesAndRecordsHistoryPerMember() {
        BulkUpdateClubMembersResult result =
                bulkUpdate(leader, ClubMemberBulkAction.REMOVE, null, officer, firstMember);

        assertThat(result.updated()).isEqualTo(2);
        assertThat(clubMemberRepository.findAllByClubIdOrderedByRoleAndJoinedAt(club.getId()))
                .extracting(ClubMember::getId).containsExactly(leader.getId(), secondMember.getId());
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member WHERE id IN (?, ?) AND deleted_at IS NOT NULL",
                Integer.class, officer.getId(), firstMember.getId())).isEqualTo(2);
        assertThat(historyRepository.findAll())
                .extracting(ClubMemberHistory::getTargetUserId, ClubMemberHistory::getEventType,
                        ClubMemberHistory::getFromRole, ClubMemberHistory::getToRole)
                .containsExactlyInAnyOrder(
                        tuple(userIdOf(officer), ClubMemberEventType.REMOVED, ClubMemberRole.OFFICER, null),
                        tuple(userIdOf(firstMember), ClubMemberEventType.REMOVED, ClubMemberRole.MEMBER, null));
    }

    @Test
    @DisplayName("다른 동아리 부원·없는 부원·탈퇴한 계정이 섞이면 그 사람만 같은 사유로 실패하고 나머지는 처리된다")
    void unreachableMembersFailWithSameReasonWhileOthersSucceed() {
        ClubMember otherClubMember = clubMemberRepository.save(ClubMember.asMember(saveActiveClub(), saveUser()));
        Long unknownMemberId = otherClubMember.getId() + 1_000;
        // 멤버십 정리 이전에 탈퇴한 계정의 잔존 행 — 단건과 같이 없는 부원으로 본다(#753).
        jdbcTemplate.update("UPDATE users SET deleted_at = NOW() WHERE id = ?", userIdOf(secondMember));

        for (ClubMemberBulkAction action : ClubMemberBulkAction.values()) {
            BulkUpdateClubMembersResult result = clubMemberCommandService.bulkUpdate(new BulkUpdateClubMembersCommand(
                    club.getId(),
                    List.of(otherClubMember.getId(), unknownMemberId, secondMember.getId(), firstMember.getId()),
                    userIdOf(leader), action, 3));

            assertThat(result.updated()).as("%s", action).isEqualTo(1);
            assertThat(result.failures()).as("%s", action).containsExactly(
                    new BulkUpdateClubMembersResult.Failure(otherClubMember.getId(), NOT_FOUND_REASON),
                    new BulkUpdateClubMembersResult.Failure(unknownMemberId, NOT_FOUND_REASON),
                    new BulkUpdateClubMembersResult.Failure(secondMember.getId(), NOT_FOUND_REASON));
        }

        ClubMember untouched = clubMemberRepository.findById(otherClubMember.getId()).orElseThrow();
        assertThat(untouched.getRole()).isEqualTo(ClubMemberRole.MEMBER);
        assertThat(untouched.getGeneration()).isNull();
        assertThat(historyRepository.findAll()).extracting(ClubMemberHistory::getTargetUserId)
                .containsOnly(userIdOf(firstMember));
    }

    @Test
    @DisplayName("회장 본인이 섞인 승급·강등·강퇴는 본인만 단건과 같은 사유로 실패하고 나머지는 처리된다")
    void leaderSelfIsRejectedWithSingleApiReason() {
        BulkUpdateClubMembersResult demoted =
                bulkUpdate(leader, ClubMemberBulkAction.DEMOTE, null, leader, officer);
        assertThat(demoted.updated()).isEqualTo(1);
        assertThat(demoted.failures()).containsExactly(
                new BulkUpdateClubMembersResult.Failure(leader.getId(), "본인의 역할은 변경할 수 없습니다."));

        BulkUpdateClubMembersResult removed =
                bulkUpdate(leader, ClubMemberBulkAction.REMOVE, null, leader, officer);
        assertThat(removed.updated()).isEqualTo(1);
        assertThat(removed.failures()).containsExactly(
                new BulkUpdateClubMembersResult.Failure(leader.getId(), "본인을 강퇴할 수 없습니다."));

        assertThat(roleOf(leader)).isEqualTo(ClubMemberRole.LEADER);
    }

    @Test
    @DisplayName("임원이 일괄 승급·강등·강퇴를 요청하면 거절되고 아무도 바뀌지 않는다")
    void officerCannotChangeRolesOrRemove() {
        for (ClubMemberBulkAction action : List.of(
                ClubMemberBulkAction.PROMOTE, ClubMemberBulkAction.DEMOTE, ClubMemberBulkAction.REMOVE)) {
            assertThatThrownBy(() -> bulkUpdate(officer, action, null, firstMember))
                    .isInstanceOf(AccessDeniedException.class);
        }

        assertThat(roleOf(firstMember)).isEqualTo(ClubMemberRole.MEMBER);
        assertThat(historyRepository.count()).isZero();
    }

    @Test
    @DisplayName("운영 중단된 동아리에서는 기수 일괄 변경도 거절된다")
    void inactiveClubRejectsBulkUpdate() {
        jdbcTemplate.update("UPDATE club SET status = 'INACTIVE' WHERE id = ?", club.getId());

        assertThatThrownBy(() -> bulkUpdate(leader, ClubMemberBulkAction.CHANGE_GENERATION, 2, firstMember))
                .isInstanceOf(ClubMemberException.NotActiveClub.class);
        assertThat(clubMemberRepository.findById(firstMember.getId()).orElseThrow().getGeneration()).isNull();
    }

    @Test
    @DisplayName("같은 부원이 두 번 들어와도 한 번만 처리하고 이력도 한 건이다")
    void duplicatedMemberIdsAreProcessedOnce() {
        BulkUpdateClubMembersResult result =
                bulkUpdate(leader, ClubMemberBulkAction.REMOVE, null, firstMember, firstMember);

        assertThat(result.updated()).isEqualTo(1);
        assertThat(result.failures()).isEmpty();
        assertThat(historyRepository.count()).isEqualTo(1);
    }

    @Test
    @DisplayName("기수 일괄 변경의 SQL 준비 횟수는 3명이든 40명이든 같다")
    void generationChangeStatementCountDoesNotGrowWithMembers() {
        List<Long> memberIds = IntStream.range(0, 40)
                .mapToObj(index -> clubMemberRepository.save(ClubMember.asMember(club, saveUser())).getId())
                .toList();
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);

        long fewStatements = countStatements(statistics, memberIds.subList(0, 3), 5);
        long manyStatements = countStatements(statistics, memberIds, 6);

        assertThat(manyStatements).isEqualTo(fewStatements);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_member WHERE generation = 6", Integer.class)).isEqualTo(40);
    }

    private long countStatements(Statistics statistics, List<Long> memberIds, int generation) {
        long before = statistics.getPrepareStatementCount();
        clubMemberCommandService.bulkUpdate(new BulkUpdateClubMembersCommand(
                club.getId(), memberIds, userIdOf(leader), ClubMemberBulkAction.CHANGE_GENERATION, generation));
        return statistics.getPrepareStatementCount() - before;
    }

    private BulkUpdateClubMembersResult bulkUpdate(ClubMember requester, ClubMemberBulkAction action,
                                                   Integer generation, ClubMember... targets) {
        return clubMemberCommandService.bulkUpdate(new BulkUpdateClubMembersCommand(
                club.getId(), List.of(targets).stream().map(ClubMember::getId).toList(),
                userIdOf(requester), action, generation));
    }

    private ClubMemberRole roleOf(ClubMember member) {
        return clubMemberRepository.findById(member.getId()).orElseThrow().getRole();
    }

    private Long userIdOf(ClubMember member) {
        return member.getUser().getId();
    }

    private User saveUser() {
        return userRepository.save(UserFixture.unique());
    }

    private Club saveActiveClub() {
        Club created = Club.create("일괄처리동아리-" + sequence.getAndIncrement(),
                ClubCategory.ACADEMIC, "분과", "설명", null);
        ReflectionTestUtils.setField(created, "status", ClubStatus.ACTIVE);
        return clubRepository.save(created);
    }
}
