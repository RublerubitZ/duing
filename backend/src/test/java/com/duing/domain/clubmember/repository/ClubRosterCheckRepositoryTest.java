package com.duing.domain.clubmember.repository;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubRosterCheck;
import com.duing.domain.clubmember.entity.ClubRosterCheckResult;
import com.duing.domain.user.repository.UserRepository;
import java.time.Instant;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.support.TransactionTemplate;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubRosterCheckRepositoryTest extends IntegrationTestBase {

    private static final Instant FIRST_ACTED_AT = Instant.parse("2027-02-20T01:00:00Z");
    private static final Instant SECOND_ACTED_AT = Instant.parse("2027-02-20T02:00:00Z");

    @Autowired
    private ClubRosterCheckRepository rosterCheckRepository;

    @Autowired
    private ClubRepository clubRepository;

    @Autowired
    private UserRepository userRepository;

    @Autowired
    private TransactionTemplate transactionTemplate;

    private Long clubId;
    private Long leaderId;
    private Long officerId;

    @BeforeEach
    void setUp() {
        clubId = clubRepository.save(ClubFixture.academic("점검동아리")).getId();
        leaderId = userRepository.save(UserFixture.unique()).getId();
        officerId = userRepository.save(UserFixture.unique()).getId();
    }

    @Test
    @DisplayName("같은 동아리·학기는 한 번만 들어가고 먼저 넣은 결과가 남는다")
    void firstRecordOfSemesterWins() {
        int firstInserted = insert(clubId, 2027, 1, ClubRosterCheckResult.DONE, officerId, FIRST_ACTED_AT);
        int secondInserted = insert(clubId, 2027, 1, ClubRosterCheckResult.SKIPPED, leaderId, SECOND_ACTED_AT);

        assertThat(firstInserted).isEqualTo(1);
        assertThat(secondInserted).isZero();
        assertThat(rosterCheckRepository.findAll()).singleElement().satisfies(rosterCheck -> {
            assertThat(rosterCheck.getClubId()).isEqualTo(clubId);
            assertThat(rosterCheck.getSemesterYear()).isEqualTo(2027);
            assertThat(rosterCheck.getSemesterTerm()).isEqualTo(1);
            assertThat(rosterCheck.getResult()).isEqualTo(ClubRosterCheckResult.DONE);
            assertThat(rosterCheck.getActedBy()).isEqualTo(officerId);
            assertThat(rosterCheck.getActedAt()).isEqualTo(FIRST_ACTED_AT);
        });
    }

    @Test
    @DisplayName("다른 학기·다른 동아리는 따로 들어간다")
    void otherSemesterAndOtherClubAreSeparate() {
        Long otherClubId = clubRepository.save(ClubFixture.academic("다른동아리")).getId();
        insert(clubId, 2027, 1, ClubRosterCheckResult.DONE, leaderId, FIRST_ACTED_AT);

        assertThat(rosterCheckRepository.existsByClubIdAndSemesterYearAndSemesterTerm(clubId, 2027, 1)).isTrue();
        assertThat(rosterCheckRepository.existsByClubIdAndSemesterYearAndSemesterTerm(clubId, 2027, 2)).isFalse();
        assertThat(rosterCheckRepository.existsByClubIdAndSemesterYearAndSemesterTerm(clubId, 2028, 1)).isFalse();
        assertThat(rosterCheckRepository.existsByClubIdAndSemesterYearAndSemesterTerm(otherClubId, 2027, 1)).isFalse();

        assertThat(insert(clubId, 2027, 2, ClubRosterCheckResult.SKIPPED, leaderId, SECOND_ACTED_AT)).isEqualTo(1);
        assertThat(insert(clubId, 2028, 1, ClubRosterCheckResult.DONE, leaderId, SECOND_ACTED_AT)).isEqualTo(1);
        assertThat(insert(otherClubId, 2027, 1, ClubRosterCheckResult.SKIPPED, leaderId, SECOND_ACTED_AT)).isEqualTo(1);
        assertThat(rosterCheckRepository.findAll()).extracting(ClubRosterCheck::getResult)
                .containsExactlyInAnyOrder(ClubRosterCheckResult.DONE, ClubRosterCheckResult.SKIPPED,
                        ClubRosterCheckResult.DONE, ClubRosterCheckResult.SKIPPED);
    }

    @Test
    @DisplayName("학기 3 은 거절된다")
    void thirdTermIsRejected() {
        assertThatThrownBy(() -> insert(clubId, 2027, 3, ClubRosterCheckResult.DONE, leaderId, FIRST_ACTED_AT))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("chk_club_roster_check_term");
    }

    @Test
    @DisplayName("DONE·SKIPPED 가 아닌 결과는 거절된다")
    void unknownResultIsRejected() {
        assertThatThrownBy(() -> transactionTemplate.execute(status -> rosterCheckRepository.insertIfAbsent(
                clubId, 2027, 1, "UNKNOWN", leaderId, FIRST_ACTED_AT)))
                .isInstanceOf(DataIntegrityViolationException.class)
                .hasMessageContaining("chk_club_roster_check_result");
    }

    private int insert(Long targetClubId, int semesterYear, int semesterTerm, ClubRosterCheckResult result,
                       Long actorId, Instant actedAt) {
        return transactionTemplate.execute(status -> rosterCheckRepository.insertIfAbsent(
                targetClubId, semesterYear, semesterTerm, result.name(), actorId, actedAt));
    }
}
