package com.duing.domain.clubregistration.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.lang.reflect.Field;
import java.time.LocalDateTime;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubRegistrationRepositoryTest extends IntegrationTestBase {

    private static final LocalDateTime SUBMITTED_AT = LocalDateTime.of(2026, 12, 20, 10, 0);

    @Autowired ClubRegistrationRepository clubRegistrationRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired TransactionTemplate transactionTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    @Test
    @DisplayName("V142 적용으로 club_registration 테이블이 생기고 RLS 가 켜져 있다")
    void tableExistsWithRowLevelSecurity() {
        Boolean rlsEnabled = jdbcTemplate.queryForObject(
                "SELECT c.relrowsecurity FROM pg_class c JOIN pg_namespace n ON c.relnamespace = n.oid "
                        + "WHERE n.nspname = 'public' AND c.relkind = 'r' AND c.relname = 'club_registration'",
                Boolean.class);

        assertThat(rlsEnabled).isTrue();
    }

    @Test
    @DisplayName("한 동아리에 신청 자료를 두 번 넣으면 club_id UNIQUE 에 걸린다")
    void clubIdIsUnique() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClub(ClubStatus.PENDING_APPROVAL);
        saveRegistration(club.getId(), requester.getId(), SUBMITTED_AT);

        assertThatThrownBy(() -> saveRegistration(club.getId(), requester.getId(), SUBMITTED_AT.plusMinutes(1)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("회원 수가 1~999 밖이면 CHECK 에 걸린다")
    void memberCountIsChecked() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClub(ClubStatus.PENDING_APPROVAL);

        assertThatThrownBy(() -> clubRegistrationRepository.save(ClubRegistration.submit(club.getId(),
                requester.getId(), false, 1000, 1, null, false, null, false, false, false, SUBMITTED_AT)))
                .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    @DisplayName("회원 수가 0 이면 회원 수 CHECK 에 걸린다")
    void memberCountLowerBoundIsChecked() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClub(ClubStatus.PENDING_APPROVAL);

        assertThatThrownBy(() -> clubRegistrationRepository.save(ClubRegistration.submit(club.getId(),
                requester.getId(), false, 0, 1, null, false, null, false, false, false, SUBMITTED_AT)))
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause().hasMessageContaining("chk_club_registration_member_count");
    }

    @Test
    @DisplayName("회칙이 20,000자를 넘으면 회칙 길이 CHECK 에 걸린다")
    void bylawsLengthIsChecked() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClub(ClubStatus.PENDING_APPROVAL);

        assertThatThrownBy(() -> clubRegistrationRepository.save(ClubRegistration.submit(club.getId(),
                requester.getId(), true, 25, 25, null, false, "가".repeat(20_001), true, true, true, SUBMITTED_AT)))
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause().hasMessageContaining("chk_club_registration_bylaws_length");
    }

    @Test
    @DisplayName("최소 회원 수가 1 미만이면 CHECK 에 걸린다")
    void minMembersRequiredIsChecked() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClub(ClubStatus.PENDING_APPROVAL);

        assertThatThrownBy(() -> clubRegistrationRepository.save(ClubRegistration.submit(club.getId(),
                requester.getId(), false, 10, 0, null, false, null, false, false, false, SUBMITTED_AT)))
                .isInstanceOf(DataIntegrityViolationException.class)
                .rootCause().hasMessageContaining("chk_club_registration_min_members_required");
    }

    @Test
    @DisplayName("열린 신청 찾기는 승인 대기·반려 동아리의 id 만 돌려주고 취소된 신청·삭제된 동아리·승인된 동아리는 건너뛴다")
    void findOpenClubIdSkipsClosedRegistrations() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club approved = saveClub(ClubStatus.ACTIVE);
        saveRegistration(approved.getId(), requester.getId(), SUBMITTED_AT);
        Club cancelled = saveClub(ClubStatus.PENDING_APPROVAL);
        saveRegistration(cancelled.getId(), requester.getId(), SUBMITTED_AT.plusMinutes(1));
        jdbcTemplate.update("UPDATE club_registration SET cancelled_at = ? WHERE club_id = ?",
                SUBMITTED_AT.plusMinutes(2), cancelled.getId());
        Club deleted = saveClub(ClubStatus.REJECTED);
        saveRegistration(deleted.getId(), requester.getId(), SUBMITTED_AT.plusMinutes(3));
        jdbcTemplate.update("UPDATE club SET deleted_at = NOW() WHERE id = ?", deleted.getId());

        assertThat(clubRegistrationRepository.findOpenClubIdByRequester(requester.getId())).isEmpty();

        Club rejected = saveClub(ClubStatus.REJECTED);
        saveRegistration(rejected.getId(), requester.getId(), SUBMITTED_AT.plusMinutes(4));

        assertThat(clubRegistrationRepository.findOpenClubIdByRequester(requester.getId()))
                .contains(rejected.getId());
        User stranger = userRepository.save(UserFixture.unique());
        assertThat(clubRegistrationRepository.findOpenClubIdByRequester(stranger.getId())).isEmpty();
    }

    @Test
    @DisplayName("동아리 id 로 신청 자료를 찾고, 잠금 조회도 같은 행을 돌려준다")
    void findsByClubId() throws Exception {
        User requester = userRepository.save(UserFixture.unique());
        Club club = saveClub(ClubStatus.PENDING_APPROVAL);
        ClubRegistration saved = saveRegistration(club.getId(), requester.getId(), SUBMITTED_AT);

        assertThat(clubRegistrationRepository.findByClubId(club.getId()))
                .map(ClubRegistration::getId).contains(saved.getId());
        Long lockedId = transactionTemplate.execute(status ->
                clubRegistrationRepository.findByClubIdForUpdate(club.getId()).orElseThrow().getId());
        assertThat(lockedId).isEqualTo(saved.getId());
    }

    private Club saveClub(ClubStatus status) throws Exception {
        Club club = Club.create("신청저장소동아리-" + sequence.getAndIncrement(),
                ClubCategory.ACADEMIC, "학술", "설명", null);
        Field statusField = Club.class.getDeclaredField("status");
        statusField.setAccessible(true);
        statusField.set(club, status);
        return clubRepository.save(club);
    }

    private ClubRegistration saveRegistration(Long clubId, Long requesterId, LocalDateTime submittedAt) {
        return clubRegistrationRepository.save(ClubRegistration.submit(clubId, requesterId, false, 10, 1, null,
                false, null, false, false, false, submittedAt));
    }
}
