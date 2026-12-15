package com.duing.domain.clubregistration;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * deploy/PRIVACY-REQUESTS.md 의 SQL 을 그대로 실행해 본다 — 비상 때 처음 돌려 보는 SQL 이 틀리지 않게. 런북은 운영(JVM=UTC)
 * 벽시계 기준이라 테스트도 UTC 벽시계로 시각을 넣는다. 런북 글자와 다르면 runbookContainsExactSql 이 실패한다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubRegistrationRunbookSqlTest extends IntegrationTestBase {

    private static final Path RUNBOOK = Path.of("../deploy/PRIVACY-REQUESTS.md");

    static final String SAME_REQUESTER_UNPURGED_SQL = """
            SELECT id, club_id, reviewed_at, cancelled_at
              FROM club_registration
             WHERE requester_user_id = (SELECT requester_user_id FROM club_registration WHERE id = <신청 id>)
               AND pii_purged_at IS NULL;
            """;

    static final String PURGE_ONE_SQL = """
            UPDATE club_registration
               SET encrypted_details = NULL,
                   pii_purged_at = (now() AT TIME ZONE 'UTC'),
                   updated_at = (now() AT TIME ZONE 'UTC')
             WHERE id = <신청 id> AND pii_purged_at IS NULL;
            """;

    static final String CLEAR_STALE_REVIEWED_AT_SQL = """
            UPDATE club_registration r
               SET reviewed_at = NULL,
                   updated_at = (now() AT TIME ZONE 'UTC')
              FROM club c
             WHERE c.id = r.club_id
               AND c.status = 'PENDING_APPROVAL' AND c.deleted_at IS NULL
               AND r.reviewed_at IS NOT NULL AND r.cancelled_at IS NULL;
            """;

    static final String PURGE_EXPIRED_SQL = """
            UPDATE club_registration
               SET encrypted_details = NULL,
                   pii_purged_at = (now() AT TIME ZONE 'UTC'),
                   updated_at = (now() AT TIME ZONE 'UTC')
             WHERE pii_purged_at IS NULL
               AND COALESCE(reviewed_at, cancelled_at) < (now() AT TIME ZONE 'UTC') - INTERVAL '45 days';
            """;

    static final String BACKFILL_REVIEWED_AT_SQL = """
            UPDATE club_registration r
               SET reviewed_at = c.status_changed_at,
                   updated_at = (now() AT TIME ZONE 'UTC')
              FROM club c
             WHERE c.id = r.club_id
               AND r.reviewed_at IS NULL AND r.cancelled_at IS NULL
               AND c.status <> 'PENDING_APPROVAL' AND c.status_changed_at IS NOT NULL;
            """;

    @Autowired ClubRegistrationRepository clubRegistrationRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    private User requester;

    @BeforeEach
    void setUp() {
        requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
    }

    @Test
    @DisplayName("런북의 SQL 다섯 개가 이 테스트가 실행해 보는 문장과 글자까지 같다")
    void runbookContainsExactSql() throws IOException {
        assertThat(Files.readString(RUNBOOK)).contains(SAME_REQUESTER_UNPURGED_SQL, PURGE_ONE_SQL,
                CLEAR_STALE_REVIEWED_AT_SQL, PURGE_EXPIRED_SQL, BACKFILL_REVIEWED_AT_SQL);
    }

    @Test
    @DisplayName("처리정지 요청의 신청 자료 찾기 SQL 은 같은 신청자의 취소된 옛 신청까지 찾고 파기된 건과 남의 신청은 뺀다")
    void sameRequesterUnpurgedFindsCancelledOlderRows() {
        Long current = saveRegistration("다시신청한동아리");
        Long cancelledOlder = saveRegistration("취소한옛신청");
        Long alreadyPurged = saveRegistration("이미파기된신청");
        User otherRequester = userRepository.save(ClubRegistrationFixture.student("20260002"));
        Long othersRegistration = saveRegistration("남의신청", otherRequester);
        jdbcTemplate.update("UPDATE club_registration SET cancelled_at = (now() AT TIME ZONE 'UTC') WHERE id = ?",
                cancelledOlder);
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = NULL, "
                + "pii_purged_at = (now() AT TIME ZONE 'UTC') WHERE id = ?", alreadyPurged);

        List<Long> foundIds = jdbcTemplate.query(
                SAME_REQUESTER_UNPURGED_SQL.replace("<신청 id>", String.valueOf(current)),
                (resultSet, rowNumber) -> resultSet.getLong("id"));

        assertThat(foundIds).containsExactlyInAnyOrder(current, cancelledOlder)
                .doesNotContain(alreadyPurged, othersRegistration);
    }

    @Test
    @DisplayName("처리정지 요청의 앞당겨 파기 SQL 은 그 신청 자료 한 건만 지운다")
    void purgeOneTouchesOnlyTarget() {
        Long target = saveRegistration("처리정지대상");
        Long other = saveRegistration("처리정지이웃");

        int updated = jdbcTemplate.update(PURGE_ONE_SQL.replace("<신청 id>", String.valueOf(target)));

        assertThat(updated).isEqualTo(1);
        assertThat(encryptedDetailsOf(target)).isNull();
        // 파기 표시가 없으면 화면·리더가 '명단 없음(깨짐)'으로 본다 — 암호문과 함께 찍혀야 한다.
        assertThat(piiPurgedAtOf(target)).isNotNull();
        assertThat(encryptedDetailsOf(other)).isEqualTo("seed-ciphertext");
        assertThat(piiPurgedAtOf(other)).isNull();
    }

    @Test
    @DisplayName("롤백 때 수동 파기 SQL 은 심사·취소 뒤 46일 지난 건만 지우고 파기 표시를 남기며, 44일 지난 건·심사 대기 건·이미 파기된 건은 그대로 둔다")
    void purgeExpiredMatchesJobCondition() {
        Long expired = saveRegistration("수동파기46일");
        Long recent = saveRegistration("수동파기44일");
        Long pending = saveRegistration("수동파기대기");
        Long cancelledExpired = saveRegistration("수동파기취소46일");
        Long alreadyPurged = saveRegistration("수동파기이미파기");
        setReviewedAt(expired, LocalDateTime.now(ZoneOffset.UTC).minusDays(46));
        setReviewedAt(recent, LocalDateTime.now(ZoneOffset.UTC).minusDays(44));
        jdbcTemplate.update("UPDATE club_registration SET cancelled_at = ? WHERE id = ?",
                Timestamp.valueOf(LocalDateTime.now(ZoneOffset.UTC).minusDays(46)), cancelledExpired);
        LocalDateTime originalPurgedAt = LocalDateTime.of(2026, 3, 1, 4, 45);
        setReviewedAt(alreadyPurged, LocalDateTime.now(ZoneOffset.UTC).minusDays(100));
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = NULL, pii_purged_at = ? WHERE id = ?",
                Timestamp.valueOf(originalPurgedAt), alreadyPurged);

        jdbcTemplate.update(PURGE_EXPIRED_SQL);

        assertThat(encryptedDetailsOf(expired)).isNull();
        assertThat(piiPurgedAtOf(expired)).isNotNull();
        assertThat(encryptedDetailsOf(cancelledExpired)).isNull();
        assertThat(piiPurgedAtOf(cancelledExpired)).isNotNull();
        assertThat(encryptedDetailsOf(recent)).isEqualTo("seed-ciphertext");
        assertThat(piiPurgedAtOf(recent)).isNull();
        assertThat(encryptedDetailsOf(pending)).isEqualTo("seed-ciphertext");
        assertThat(piiPurgedAtOf(pending)).isNull();
        assertThat(piiPurgedAtOf(alreadyPurged)).isEqualTo(originalPurgedAt);
    }

    @Test
    @DisplayName("낡은 심사 시각 비우기 SQL 을 먼저 돌리면 반려 뒤 다시 대기로 돌아온 신청은 수동 파기에 걸리지 않는다")
    void clearStaleReviewedAtProtectsReturnedToPending() {
        Long returnedToPending = saveRegistration("반려뒤재심사");
        Long stillRejected = saveRegistration("반려그대로");
        LocalDateTime reviewedLongAgo = LocalDateTime.now(ZoneOffset.UTC).minusDays(46);
        setReviewedAt(returnedToPending, reviewedLongAgo);
        setReviewedAt(stillRejected, reviewedLongAgo);
        setClubStatus(returnedToPending, "PENDING_APPROVAL");
        setClubStatus(stillRejected, "REJECTED");
        // WHERE 의 나머지 가드 — 대기를 떠난 동아리(ACTIVE)와 대기인 채 삭제된 동아리의 심사 시각은 건드리지 않는다.
        Long approved = saveRegistration("승인된동아리");
        Long deletedWhilePending = saveRegistration("대기중삭제");
        setReviewedAt(approved, reviewedLongAgo);
        setReviewedAt(deletedWhilePending, reviewedLongAgo);
        setClubStatus(approved, "ACTIVE");
        jdbcTemplate.update("UPDATE club SET deleted_at = (now() AT TIME ZONE 'UTC') "
                + "WHERE id = (SELECT club_id FROM club_registration WHERE id = ?)", deletedWhilePending);

        jdbcTemplate.update(CLEAR_STALE_REVIEWED_AT_SQL);
        jdbcTemplate.update(PURGE_EXPIRED_SQL);

        assertThat(reviewedAtOf(returnedToPending)).isNull();
        assertThat(encryptedDetailsOf(returnedToPending)).isEqualTo("seed-ciphertext");
        assertThat(encryptedDetailsOf(stillRejected)).isNull();
        // 값 비교는 하지 않는다 — DB 가 마이크로초로 잘라 넣은 값과 어긋날 수 있다.
        assertThat(reviewedAtOf(approved)).isNotNull();
        assertThat(reviewedAtOf(deletedWhilePending)).isNotNull();
    }

    @Test
    @DisplayName("다시 올린 직후 심사 시각 채우기 SQL 은 심사 시각이 빈 채 대기를 떠난 신청에만 동아리의 마지막 상태 변경 시각을 넣고, 이미 있는 심사 시각과 취소된 신청은 건드리지 않는다")
    void backfillFillsOnlyReviewedClubs() {
        Long approvedDuringRollback = saveRegistration("롤백중승인");
        Long stillPending = saveRegistration("롤백중대기");
        Long alreadyReviewed = saveRegistration("이미심사시각있음");
        Long cancelled = saveRegistration("취소된신청");
        LocalDateTime approvedAt = LocalDateTime.of(2027, 1, 10, 3, 0);
        LocalDateTime laterStatusChange = LocalDateTime.of(2027, 1, 20, 3, 0);
        LocalDateTime originalReviewedAt = LocalDateTime.of(2027, 1, 5, 3, 0);
        setClubActiveSince(approvedDuringRollback, approvedAt);
        setClubActiveSince(alreadyReviewed, laterStatusChange);
        setReviewedAt(alreadyReviewed, originalReviewedAt);
        setClubActiveSince(cancelled, laterStatusChange);
        jdbcTemplate.update("UPDATE club_registration SET cancelled_at = ? WHERE id = ?",
                Timestamp.valueOf(LocalDateTime.of(2027, 1, 15, 3, 0)), cancelled);

        jdbcTemplate.update(BACKFILL_REVIEWED_AT_SQL);

        assertThat(reviewedAtOf(approvedDuringRollback)).isEqualTo(approvedAt);
        assertThat(reviewedAtOf(stillPending)).isNull();
        assertThat(reviewedAtOf(alreadyReviewed)).isEqualTo(originalReviewedAt);
        assertThat(reviewedAtOf(cancelled)).isNull();
    }

    private Long saveRegistration(String clubName) {
        return saveRegistration(clubName, requester);
    }

    private Long saveRegistration(String clubName, User registrationRequester) {
        Club club = clubRepository.save(ClubFixture.academic(clubName));
        return clubRegistrationRepository.save(ClubRegistration.submit(club.getId(), registrationRequester.getId(),
                true, 25, 25, "seed-ciphertext", true, "제1조", true, true, true, LocalDateTime.now())).getId();
    }

    private void setClubStatus(Long registrationId, String clubStatus) {
        jdbcTemplate.update("UPDATE club SET status = ? WHERE id = (SELECT club_id FROM club_registration WHERE id = ?)",
                clubStatus, registrationId);
    }

    private void setClubActiveSince(Long registrationId, LocalDateTime statusChangedAt) {
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE', status_changed_at = ? "
                + "WHERE id = (SELECT club_id FROM club_registration WHERE id = ?)",
                Timestamp.valueOf(statusChangedAt), registrationId);
    }

    private void setReviewedAt(Long registrationId, LocalDateTime reviewedAt) {
        jdbcTemplate.update("UPDATE club_registration SET reviewed_at = ? WHERE id = ?",
                Timestamp.valueOf(reviewedAt), registrationId);
    }

    private String encryptedDetailsOf(Long registrationId) {
        return jdbcTemplate.queryForObject(
                "SELECT encrypted_details FROM club_registration WHERE id = ?", String.class, registrationId);
    }

    private LocalDateTime piiPurgedAtOf(Long registrationId) {
        Timestamp piiPurgedAt = jdbcTemplate.queryForObject(
                "SELECT pii_purged_at FROM club_registration WHERE id = ?", Timestamp.class, registrationId);
        return piiPurgedAt == null ? null : piiPurgedAt.toLocalDateTime();
    }

    private LocalDateTime reviewedAtOf(Long registrationId) {
        Timestamp reviewedAt = jdbcTemplate.queryForObject(
                "SELECT reviewed_at FROM club_registration WHERE id = ?", Timestamp.class, registrationId);
        return reviewedAt == null ? null : reviewedAt.toLocalDateTime();
    }
}
