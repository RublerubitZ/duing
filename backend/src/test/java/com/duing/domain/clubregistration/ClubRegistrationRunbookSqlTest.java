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
import com.duing.domain.clubregistration.service.ClubRegistrationRetentionPolicy;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.sql.Timestamp;
import java.time.LocalDateTime;
import java.time.ZoneOffset;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * deploy/PRIVACY-REQUESTS.md 의 SQL 을 그대로 실행해 본다 — 비상 때 처음 돌려 보는 SQL 이 틀리지 않게. 런북은 운영(JVM=UTC)
 * 벽시계 기준이라 테스트도 UTC 벽시계로 시각을 넣는다. 런북 글자와 다르면 runbookContainsExactSql 이 실패한다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubRegistrationRunbookSqlTest extends IntegrationTestBase {

    private static final Path RUNBOOK = Path.of("../deploy/PRIVACY-REQUESTS.md");

    static final String FIND_BY_CLUB_NAME_SQL = """
            SELECT r.id, r.club_id, c.name, c.status, c.deleted_at, r.reviewed_at, r.cancelled_at, r.pii_purged_at,
                   r.sensitive_consent, r.consented_at, r.central_club, c.category, c.division
              FROM club_registration r JOIN club c ON c.id = r.club_id
             WHERE c.name = '<동아리 이름>';
            """;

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
             WHERE id = <신청 id> AND pii_purged_at IS NULL
            RETURNING id;
            """;

    static final String CLEAR_STALE_REVIEWED_AT_SQL = """
            UPDATE club_registration r
               SET reviewed_at = NULL,
                   updated_at = (now() AT TIME ZONE 'UTC')
              FROM club c
             WHERE c.id = r.club_id
               AND c.status = 'PENDING_APPROVAL' AND c.deleted_at IS NULL
               AND r.reviewed_at IS NOT NULL AND r.cancelled_at IS NULL
            RETURNING r.id;
            """;

    static final String PURGE_EXPIRED_SQL = """
            UPDATE club_registration r
               SET encrypted_details = NULL,
                   pii_purged_at = (now() AT TIME ZONE 'UTC'),
                   updated_at = (now() AT TIME ZONE 'UTC')
             WHERE r.pii_purged_at IS NULL
               AND COALESCE(r.reviewed_at, r.cancelled_at) < (now() AT TIME ZONE 'UTC') - INTERVAL '45 days'
               AND NOT EXISTS (SELECT 1 FROM club c
                                WHERE c.id = r.club_id
                                  AND c.status = 'PENDING_APPROVAL' AND c.deleted_at IS NULL
                                  AND r.cancelled_at IS NULL)
            RETURNING r.id;
            """;

    static final String BACKFILL_REVIEWED_AT_SQL = """
            UPDATE club_registration r
               SET reviewed_at = c.status_changed_at,
                   updated_at = (now() AT TIME ZONE 'UTC')
              FROM club c
             WHERE c.id = r.club_id
               AND r.reviewed_at IS NULL AND r.cancelled_at IS NULL
               AND c.status <> 'PENDING_APPROVAL' AND c.status_changed_at IS NOT NULL
            RETURNING r.id;
            """;

    @Autowired ClubRegistrationRepository clubRegistrationRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired PlatformTransactionManager transactionManager;

    private User requester;

    @BeforeEach
    void setUp() {
        requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
    }

    @Test
    @DisplayName("런북의 SQL 여섯 개가 이 테스트가 실행해 보는 문장과 글자까지 같다")
    void runbookContainsExactSql() throws IOException {
        assertThat(Files.readString(RUNBOOK)).contains(FIND_BY_CLUB_NAME_SQL, SAME_REQUESTER_UNPURGED_SQL,
                PURGE_ONE_SQL, CLEAR_STALE_REVIEWED_AT_SQL, PURGE_EXPIRED_SQL, BACKFILL_REVIEWED_AT_SQL);
    }

    @Test
    @DisplayName("이름 검색 SQL 은 화면에 없는 삭제된 동아리의 신청까지 찾고 별도 동의 여부와 지금 분과를 함께 보여 준다")
    void findByClubNameShowsDeletedClubAndSensitiveConsent() {
        Long cancelled = saveRegistration("이름으로찾기");
        saveRegistration("다른이름");
        softDeleteClub(cancelled);
        jdbcTemplate.update("UPDATE club_registration SET sensitive_consent = TRUE WHERE id = ?", cancelled);

        List<Map<String, Object>> foundRows = jdbcTemplate.queryForList(
                FIND_BY_CLUB_NAME_SQL.replace("<동아리 이름>", "이름으로찾기"));

        assertThat(foundRows).singleElement().satisfies(row -> assertThat(row)
                .containsEntry("id", cancelled)
                .containsEntry("sensitive_consent", true)
                .containsKeys("category", "division", "consented_at"));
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
    @DisplayName("처리정지 요청의 앞당겨 파기 SQL 은 심사 중(승인 대기)인 신청이라도 그 신청 자료 한 건만 지우고 그 id 를 돌려주며, 다시 돌리면 아무 id 도 돌려주지 않는다")
    void purgeOneTouchesOnlyTarget() {
        // 픽스처 동아리는 승인 대기다 — 정보주체의 처리정지는 심사 중이어도 지운다(파기 잡·수동 파기의 심사 대기 예외와 다르다).
        Long target = saveRegistration("처리정지대상");
        Long other = saveRegistration("처리정지이웃");
        setReviewedAt(target, LocalDateTime.now(ZoneOffset.UTC).minusDays(46));

        List<Long> purgedIds = runReturningIds(PURGE_ONE_SQL.replace("<신청 id>", String.valueOf(target)));
        List<Long> rerunIds = runReturningIds(PURGE_ONE_SQL.replace("<신청 id>", String.valueOf(target)));

        assertThat(purgedIds).containsExactly(target);
        assertThat(rerunIds).isEmpty();
        assertThat(encryptedDetailsOf(target)).isNull();
        // 파기 표시가 없으면 화면·리더가 '명단 없음(깨짐)'으로 본다 — 암호문과 함께 찍혀야 한다.
        assertThat(piiPurgedAtOf(target)).isNotNull();
        assertThat(encryptedDetailsOf(other)).isEqualTo("seed-ciphertext");
        assertThat(piiPurgedAtOf(other)).isNull();
    }

    @Test
    @DisplayName("롤백 때 수동 파기 SQL 은 심사·취소 뒤 46일 지난 건만 지우고 파기 표시를 남기며 그 id 를 돌려주고, 44일 지난 건·심사 대기 건·이미 파기된 건은 그대로 둔다")
    void purgeExpiredMatchesJobCondition() {
        Long expired = saveRegistration("수동파기46일");
        setClubStatus(expired, "REJECTED");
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

        List<Long> purgedIds = runReturningIds(PURGE_EXPIRED_SQL);

        assertThat(purgedIds).containsExactlyInAnyOrder(expired, cancelledExpired);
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

        List<Long> clearedIds = runReturningIds(CLEAR_STALE_REVIEWED_AT_SQL);
        runReturningIds(PURGE_EXPIRED_SQL);

        assertThat(clearedIds).containsExactly(returnedToPending);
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

        List<Long> filledIds = runReturningIds(BACKFILL_REVIEWED_AT_SQL);

        assertThat(filledIds).containsExactly(approvedDuringRollback);
        assertThat(reviewedAtOf(approvedDuringRollback)).isEqualTo(approvedAt);
        assertThat(reviewedAtOf(stillPending)).isNull();
        assertThat(reviewedAtOf(alreadyReviewed)).isEqualTo(originalReviewedAt);
        assertThat(reviewedAtOf(cancelled)).isNull();
    }

    @Test
    @DisplayName("낡은 심사 시각 비우기를 빠뜨려도 수동 파기 SQL 은 승인 대기 동아리의 신청을 건너뛰고, 승인 대기인 채 삭제된 동아리의 신청은 지금처럼 지운다")
    void purgeExpiredSkipsClubAwaitingReviewWithoutClearStep() {
        LocalDateTime reviewedLongAgo = LocalDateTime.now(ZoneOffset.UTC).minusDays(46);
        Long underReview = saveRegistration("비우기빠뜨린재심사");
        setReviewedAt(underReview, reviewedLongAgo);
        Long rejected = saveRegistration("비우기빠뜨린반려");
        setReviewedAt(rejected, reviewedLongAgo);
        setClubStatus(rejected, "REJECTED");
        // 학생 취소는 동아리를 승인 대기 상태 그대로 soft delete 한다.
        Long cancelledWhilePending = saveRegistration("대기중취소");
        jdbcTemplate.update("UPDATE club_registration SET cancelled_at = ? WHERE id = ?",
                Timestamp.valueOf(reviewedLongAgo), cancelledWhilePending);
        softDeleteClub(cancelledWhilePending);
        Long staleReviewedThenDeleted = saveRegistration("낡은심사시각삭제");
        setReviewedAt(staleReviewedThenDeleted, reviewedLongAgo);
        softDeleteClub(staleReviewedThenDeleted);

        List<Long> purgedIds = runReturningIds(PURGE_EXPIRED_SQL);

        assertThat(purgedIds).containsExactlyInAnyOrder(rejected, cancelledWhilePending, staleReviewedThenDeleted);
        assertThat(encryptedDetailsOf(underReview)).isEqualTo("seed-ciphertext");
        assertThat(piiPurgedAtOf(underReview)).isNull();
    }

    @Test
    @DisplayName("수동 파기 SQL 과 파기 잡의 쿼리는 같은 자료에서 같은 신청을 지운다")
    void purgeExpiredSqlAndJobQueryPurgeSameRows() {
        LocalDateTime longAgo = LocalDateTime.now(ZoneOffset.UTC).minusDays(46);
        LocalDateTime recently = LocalDateTime.now(ZoneOffset.UTC).minusDays(44);
        Long rejectedLongAgo = saveRegistration("일치반려46일");
        setReviewedAt(rejectedLongAgo, longAgo);
        setClubStatus(rejectedLongAgo, "REJECTED");
        Long approvedRecently = saveRegistration("일치승인44일");
        setReviewedAt(approvedRecently, recently);
        setClubStatus(approvedRecently, "ACTIVE");
        Long underReview = saveRegistration("일치재심사대기");
        setReviewedAt(underReview, longAgo);
        Long neverReviewed = saveRegistration("일치심사대기");
        Long cancelledWhilePending = saveRegistration("일치대기중취소");
        jdbcTemplate.update("UPDATE club_registration SET cancelled_at = ? WHERE id = ?",
                Timestamp.valueOf(longAgo), cancelledWhilePending);
        softDeleteClub(cancelledWhilePending);
        Long staleReviewedThenDeleted = saveRegistration("일치낡은심사시각삭제");
        setReviewedAt(staleReviewedThenDeleted, longAgo);
        softDeleteClub(staleReviewedThenDeleted);
        List<Long> seeded = List.of(rejectedLongAgo, approvedRecently, underReview, neverReviewed,
                cancelledWhilePending, staleReviewedThenDeleted);

        List<Long> purgedBySql = runReturningIds(PURGE_EXPIRED_SQL);
        jdbcTemplate.update("UPDATE club_registration SET encrypted_details = 'seed-ciphertext', pii_purged_at = NULL");
        LocalDateTime systemNow = LocalDateTime.now(ZoneOffset.UTC);
        new TransactionTemplate(transactionManager).executeWithoutResult(status -> clubRegistrationRepository
                .purgeExpired(systemNow.minus(ClubRegistrationRetentionPolicy.RETENTION_PERIOD), systemNow));
        List<Long> purgedByJobQuery = seeded.stream().filter(id -> piiPurgedAtOf(id) != null).toList();

        assertThat(purgedBySql).containsExactlyInAnyOrder(rejectedLongAgo, cancelledWhilePending, staleReviewedThenDeleted);
        assertThat(purgedByJobQuery).containsExactlyInAnyOrderElementsOf(purgedBySql);
    }

    private List<Long> runReturningIds(String runbookSql) {
        // 런북의 UPDATE 는 모두 RETURNING 으로 바뀐 행의 id 를 돌려준다 — update() 로 돌리면 결과 행 때문에 실패한다.
        return jdbcTemplate.queryForList(runbookSql, Long.class);
    }

    private void softDeleteClub(Long registrationId) {
        jdbcTemplate.update("UPDATE club SET deleted_at = (now() AT TIME ZONE 'UTC') "
                + "WHERE id = (SELECT club_id FROM club_registration WHERE id = ?)", registrationId);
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
