package com.duing.domain.clubregistration.job;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubregistration.config.ClubRegistrationPurgeJobConfig;
import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.clubregistration.service.AdminClubRegistrationQueryService;
import com.duing.domain.clubregistration.service.ClubRegistrationRetentionPolicy;
import com.duing.domain.clubregistration.service.dto.query.AdminClubRegistrationQuery;
import com.duing.domain.clubregistration.service.dto.query.ClubRegistrationRequirementCheck;
import com.duing.domain.federation.config.FederationInquiryPurgeJobConfig;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.jobrun.JobRunOutcome;
import com.duing.global.jobrun.JobRunRecorder;
import com.duing.global.jobrun.MonitoredJob;
import com.duing.global.jobrun.entity.ScheduledJobRun;
import com.duing.global.jobrun.repository.ScheduledJobRunRepository;
import com.duing.global.privacy.PiiRetentionJobConfig;
import com.duing.global.time.TimeMapper;
import java.sql.Timestamp;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationContext;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * 파기 잡 통합 테스트(FederationInquiryPurgeJobTest 전례) — 잡 메서드를 직접 부른다(크론은 테스트에서 돌지 않는다).
 * 시각은 엔티티 메서드로 과거에 둔다. 46/44일로 경계 양쪽을 하루씩 띄워 존 차이(최대 9시간)에 흔들리지 않게 한다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {
        "duing.club-registration.purge.enabled=true",
        "duing.privacy.retention.enabled=false",
        "duing.federation-inquiry.purge.enabled=false"
})
class ClubRegistrationPurgeJobTest extends IntegrationTestBase {

    // 잡은 복호화하지 않는다 — 암호문 자리에 아무 문자열이나 둔다.
    private static final String SEED_CIPHERTEXT = "seed-ciphertext";
    private static final String BYLAWS = "제1조(목적) 이 동아리는 학술 활동을 목적으로 한다.";
    /** 총동연 신청 자료 조회의 열람 로그에만 쓰이는 조회자 id — 결과에는 영향이 없다. */
    private static final Long VIEWER_ADMIN_ID = 1L;
    /** 경계 테스트용 고정 시계 — 운영 Clock 빈처럼 Asia/Seoul 존이고, 잡은 순간만 쓴다(TimeMapper.systemNow). */
    private static final Clock FIXED_CLOCK = Clock.fixed(Instant.parse("2026-09-07T20:00:00Z"), ZoneId.of("Asia/Seoul"));

    @Autowired ClubRegistrationPurgeJob job;
    @Autowired ClubRegistrationRepository clubRegistrationRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @Autowired AdminClubRegistrationQueryService adminClubRegistrationQueryService;
    @Autowired ScheduledJobRunRepository scheduledJobRunRepository;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired ApplicationContext applicationContext;
    @Autowired PlatformTransactionManager platformTransactionManager;
    @Autowired JobRunRecorder jobRunRecorder;

    private User requester;

    @BeforeEach
    void setUp() {
        requester = userRepository.save(ClubRegistrationFixture.student("20260001"));
    }

    @Test
    @DisplayName("파기 잡만 켜도 잡과 스케줄 설정이 함께 등록되고, 꺼 둔 PII·문의 파기 잡 설정은 함께 깨우지 않는다")
    void enablingRegistersJobAndSchedulingWithoutWakingOtherPurgeJobs() {
        assertThat(applicationContext.getBeanNamesForType(ClubRegistrationPurgeJobConfig.class)).isNotEmpty();
        assertThat(applicationContext.getBeanNamesForType(ClubRegistrationPurgeJob.class)).isNotEmpty();
        assertThat(applicationContext.getBeanNamesForType(PiiRetentionJobConfig.class)).isEmpty();
        assertThat(applicationContext.getBeanNamesForType(FederationInquiryPurgeJobConfig.class)).isEmpty();
    }

    @Test
    @DisplayName("심사가 끝난 지 46일 지난 신청은 명단 암호문이 지워지고 파기 시각이 남으며 회칙·회원 수는 그대로고, 44일 지난 신청은 그대로다")
    void purgesReviewedOver45DaysAndKeepsRecent() {
        ClubRegistration expired = saveReviewed("파기대상46일", LocalDateTime.now().minusDays(46));
        ClubRegistration recent = saveReviewed("파기안함44일", LocalDateTime.now().minusDays(44));

        job.run();

        Map<String, Object> expiredRow = row(expired.getId());
        assertThat(expiredRow.get("encrypted_details")).isNull();
        assertThat(expiredRow.get("pii_purged_at")).isNotNull();
        assertThat(expiredRow.get("bylaws_text")).isEqualTo(BYLAWS);
        assertThat(expiredRow.get("member_count")).isEqualTo(25);
        Map<String, Object> recentRow = row(recent.getId());
        assertThat(recentRow.get("encrypted_details")).isEqualTo(SEED_CIPHERTEXT);
        assertThat(recentRow.get("pii_purged_at")).isNull();
    }

    @Test
    @DisplayName("학생이 취소한 지 46일 지난 신청도 파기된다")
    void purgesCancelledOver45Days() {
        ClubRegistration cancelled = saveCentralRegistration("취소파기46일");
        cancelled.markCancelled(LocalDateTime.now().minusDays(46));
        clubRegistrationRepository.save(cancelled);

        job.run();

        assertThat(row(cancelled.getId()).get("encrypted_details")).isNull();
    }

    @Test
    @DisplayName("심사 대기(심사·취소 시각 없음) 신청은 아무리 오래됐어도 파기되지 않는다")
    void neverPurgesPendingRegistration() {
        ClubRegistration pending = saveCentralRegistration("대기오래됨");
        Timestamp longAgo = Timestamp.valueOf(LocalDateTime.now().minusDays(400));
        jdbcTemplate.update("UPDATE club_registration SET created_at = ?, consented_at = ? WHERE id = ?",
                longAgo, longAgo, pending.getId());

        job.run();

        assertThat(row(pending.getId()).get("encrypted_details")).isEqualTo(SEED_CIPHERTEXT);
    }

    @Test
    @DisplayName("오래전에 반려됐어도 재심사로 다시 승인 대기가 된 신청은 파기되지 않는다")
    void neverPurgesRegistrationReturnedToPending() {
        ClubRegistration reopened = saveCentralRegistration("재심사대기");
        reopened.markReviewed(LocalDateTime.now().minusDays(60));
        reopened.clearReviewed();
        clubRegistrationRepository.save(reopened);

        job.run();

        assertThat(row(reopened.getId()).get("encrypted_details")).isEqualTo(SEED_CIPHERTEXT);
        assertThat(row(reopened.getId()).get("pii_purged_at")).isNull();
    }

    @Test
    @DisplayName("두 번 실행해도 이미 파기된 행의 파기 시각은 바뀌지 않고, 두 번째 실행은 0건 성공으로 기록된다")
    void isIdempotentAcrossRuns() {
        ClubRegistration expired = saveReviewed("멱등파기", LocalDateTime.now().minusDays(46));

        job.run();
        ScheduledJobRun firstRun = purgeRun();
        Object firstPurgedAt = row(expired.getId()).get("pii_purged_at");
        job.run();

        assertThat(firstRun.getLastOutcome()).isEqualTo(JobRunOutcome.SUCCESS);
        assertThat(row(expired.getId()).get("pii_purged_at")).isEqualTo(firstPurgedAt);
        ScheduledJobRun secondRun = purgeRun();
        assertThat(secondRun.getLastOutcome()).isEqualTo(JobRunOutcome.SUCCESS);
        assertThat(secondRun.getLastResultCount()).isZero();
    }

    @Test
    @DisplayName("파기를 마치면 성공과 파기한 신청 수를 기록하고, 총동연 신청 자료의 임원·지도교수 점검은 PURGED 가 된다")
    void recordsCountAndAdminViewShowsPurged() {
        ClubRegistration expired = saveReviewed("파기후점검", LocalDateTime.now().minusDays(46));

        job.run();

        assertThat(purgeRun().getLastResultCount()).isEqualTo(1);
        AdminClubRegistrationQuery afterPurge = adminClubRegistrationQueryService.findByClubId(expired.getClubId(), VIEWER_ADMIN_ID).orElseThrow();
        assertThat(afterPurge.purged()).isTrue();
        assertThat(afterPurge.members()).isNull();
        assertThat(afterPurge.detailsUnavailable()).isFalse();
        assertThat(afterPurge.requirementChecks()).extracting(ClubRegistrationRequirementCheck::result)
                .containsExactly(ClubRegistrationRequirementCheck.Outcome.MET, ClubRegistrationRequirementCheck.Outcome.PURGED,
                        ClubRegistrationRequirementCheck.Outcome.PURGED, ClubRegistrationRequirementCheck.Outcome.MET);
    }

    @Test
    @DisplayName("경계는 strict 다 — 고정 시계에서 심사 시각이 정확히 '지금 − 45일'이면 남고 1초 이르면 지우며, 파기 시각은 그 시계의 저장 존 벽시계다")
    void cutoffBoundaryIsStrictUnderFixedClock() {
        LocalDateTime systemNow = TimeMapper.systemNow(FIXED_CLOCK);
        ClubRegistration day44 = saveReviewed("경계44일", systemNow.minusDays(44));
        ClubRegistration exactly45 = saveReviewed("경계45일정각", systemNow.minusDays(45));
        ClubRegistration overBySecond = saveReviewed("경계45일1초", systemNow.minusDays(45).minusSeconds(1));
        ClubRegistration day46 = saveReviewed("경계46일", systemNow.minusDays(46));

        fixedClockJob(FIXED_CLOCK).run();

        assertThat(row(day44.getId()).get("encrypted_details")).isEqualTo(SEED_CIPHERTEXT);
        assertThat(row(exactly45.getId()).get("encrypted_details")).isEqualTo(SEED_CIPHERTEXT);
        assertThat(row(exactly45.getId()).get("pii_purged_at")).isNull();
        assertThat(row(overBySecond.getId()).get("encrypted_details")).isNull();
        assertThat(row(day46.getId()).get("encrypted_details")).isNull();
        assertThat(((Timestamp) row(day46.getId()).get("pii_purged_at")).toLocalDateTime()).isEqualTo(systemNow);
        assertThat(purgeRun().getLastResultCount()).isEqualTo(2);
    }

    @Test
    @DisplayName("총동연 화면의 파기 예정 시각에 도는 실행이 처음으로 지우고, 그 하루 전 실행은 지우지 않는다")
    void firstPurgingRunIsTheScheduledTimeShownToAdmin() {
        LocalDateTime reviewedAt = LocalDateTime.of(2026, 7, 24, 19, 30);
        ClubRegistration registration = saveReviewed("예정일일치", reviewedAt);
        Instant scheduledRun = ClubRegistrationRetentionPolicy.purgeScheduledAt(reviewedAt);

        fixedClockJob(Clock.fixed(scheduledRun.minus(Duration.ofDays(1)), ZoneId.of("Asia/Seoul"))).run();
        assertThat(row(registration.getId()).get("pii_purged_at")).isNull();

        fixedClockJob(Clock.fixed(scheduledRun, ZoneId.of("Asia/Seoul"))).run();
        assertThat(row(registration.getId()).get("encrypted_details")).isNull();
    }

    @Test
    @DisplayName("반려 뒤 재심사를 거쳐 다시 심사된 신청은 처음 반려일이 아니라 새 심사일부터 센다")
    void reReviewedRegistrationCountsFromNewReviewDate() {
        ClubRegistration reReviewed = saveCentralRegistration("재심사후승인");
        reReviewed.markReviewed(LocalDateTime.now().minusDays(60));
        reReviewed.clearReviewed();
        reReviewed.markReviewed(LocalDateTime.now().minusDays(10));
        clubRegistrationRepository.save(reReviewed);

        job.run();

        assertThat(row(reReviewed.getId()).get("encrypted_details")).isEqualTo(SEED_CIPHERTEXT);
        assertThat(row(reReviewed.getId()).get("pii_purged_at")).isNull();
    }

    @Test
    @DisplayName("반려 뒤 학생이 취소한 신청은 늦은 취소일이 아니라 앞선 심사(반려)일부터 센다")
    void rejectedThenCancelledCountsFromReviewDate() {
        ClubRegistration rejectedThenCancelled = saveCentralRegistration("반려후취소");
        rejectedThenCancelled.markReviewed(LocalDateTime.now().minusDays(46));
        rejectedThenCancelled.markCancelled(LocalDateTime.now().minusDays(2));
        clubRegistrationRepository.save(rejectedThenCancelled);

        job.run();

        assertThat(row(rejectedThenCancelled.getId()).get("encrypted_details")).isNull();
        assertThat(row(rejectedThenCancelled.getId()).get("pii_purged_at")).isNotNull();
    }

    @Test
    @DisplayName("지도교수를 적지 않은 단과대 신청(암호문 없음)도 기간이 지나면 파기 표시를 남겨 건수에 들고, 총동연 화면은 파기됨으로 본다")
    void marksCollegeRegistrationWithoutCiphertextAsPurged() {
        Club club = clubRepository.save(ClubFixture.academic("단과대암호문없음"));
        ClubRegistration college = clubRegistrationRepository.save(ClubRegistration.submit(club.getId(), requester.getId(),
                false, 10, 5, null, false, null, false, false, false, LocalDateTime.now()));
        college.markReviewed(LocalDateTime.now().minusDays(46));
        clubRegistrationRepository.save(college);
        setClubStatus(club.getId(), "ACTIVE");

        job.run();

        assertThat(row(college.getId()).get("pii_purged_at")).isNotNull();
        assertThat(purgeRun().getLastResultCount()).isEqualTo(1);
        AdminClubRegistrationQuery afterPurge = adminClubRegistrationQueryService.findByClubId(club.getId(), VIEWER_ADMIN_ID).orElseThrow();
        assertThat(afterPurge.purged()).isTrue();
        assertThat(afterPurge.detailsUnavailable()).isFalse();
        assertThat(afterPurge.purgeScheduledAt()).isNull();
        assertThat(afterPurge.requirementChecks()).extracting(ClubRegistrationRequirementCheck::result)
                .containsExactly(ClubRegistrationRequirementCheck.Outcome.MET,
                        ClubRegistrationRequirementCheck.Outcome.NOT_REQUIRED,
                        ClubRegistrationRequirementCheck.Outcome.NOT_REQUIRED,
                        ClubRegistrationRequirementCheck.Outcome.NOT_REQUIRED);
    }

    @Test
    @DisplayName("반려 뒤 다시 승인 대기가 된 동아리의 신청은 낡은 반려 시각이 46일 지났어도 파기되지 않고, 같은 신청이라도 동아리가 반려 상태면 파기된다")
    void skipsStaleReviewedAtWhileClubAwaitsReview() {
        // 롤백한 옛 이미지에서 재심사로 대기가 되면 심사 시각이 비워지지 않는다 — 심사 시각은 남고 동아리만 승인 대기다.
        ClubRegistration underReview = saveReviewed("낡은심사시각대기", LocalDateTime.now().minusDays(46));
        setClubStatus(underReview.getClubId(), "PENDING_APPROVAL");
        ClubRegistration stillRejected = saveReviewed("낡은심사시각반려", LocalDateTime.now().minusDays(46));

        job.run();

        assertThat(row(underReview.getId()).get("encrypted_details")).isEqualTo(SEED_CIPHERTEXT);
        assertThat(row(underReview.getId()).get("pii_purged_at")).isNull();
        assertThat(row(stillRejected.getId()).get("encrypted_details")).isNull();
        assertThat(purgeRun().getLastResultCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("승인 대기인 채 삭제된 동아리(학생 취소·폐쇄)의 신청은 심사 대기 예외에 들지 않아 지금처럼 취소·심사 시각 기준으로 파기된다")
    void deletedPendingClubIsNotExemptFromPurge() {
        // 학생 취소는 동아리를 승인 대기 상태 그대로 soft delete 한다 — @SQLRestriction 은 네이티브 UPDATE 에 걸리지 않는다.
        ClubRegistration cancelledWhilePending = saveCentralRegistration("대기중취소46일");
        cancelledWhilePending.markCancelled(LocalDateTime.now().minusDays(46));
        clubRegistrationRepository.save(cancelledWhilePending);
        softDeleteClub(cancelledWhilePending.getClubId());
        ClubRegistration staleReviewedThenDeleted = saveReviewed("낡은심사시각삭제", LocalDateTime.now().minusDays(46));
        setClubStatus(staleReviewedThenDeleted.getClubId(), "PENDING_APPROVAL");
        softDeleteClub(staleReviewedThenDeleted.getClubId());
        ClubRegistration cancelledRecently = saveCentralRegistration("대기중취소44일");
        cancelledRecently.markCancelled(LocalDateTime.now().minusDays(44));
        clubRegistrationRepository.save(cancelledRecently);
        softDeleteClub(cancelledRecently.getClubId());

        job.run();

        assertThat(row(cancelledWhilePending.getId()).get("encrypted_details")).isNull();
        assertThat(row(staleReviewedThenDeleted.getId()).get("encrypted_details")).isNull();
        assertThat(row(cancelledRecently.getId()).get("encrypted_details")).isEqualTo(SEED_CIPHERTEXT);
    }

    @Test
    @DisplayName("동아리가 승인 대기면 낡은 심사 시각이 남아 있어도 총동연 신청 자료의 파기 예정 시각은 없다")
    void adminViewHasNoPurgeScheduleWhileClubAwaitsReview() {
        ClubRegistration underReview = saveReviewed("예정일대기", LocalDateTime.now().minusDays(10));
        setClubStatus(underReview.getClubId(), "PENDING_APPROVAL");

        AdminClubRegistrationQuery query =
                adminClubRegistrationQueryService.findByClubId(underReview.getClubId(), VIEWER_ADMIN_ID).orElseThrow();

        assertThat(query.reviewedAt()).isNotNull();
        assertThat(query.purgeScheduledAt()).isNull();
    }

    private ClubRegistrationPurgeJob fixedClockJob(Clock clock) {
        return new ClubRegistrationPurgeJob(clock, clubRegistrationRepository, platformTransactionManager, jobRunRecorder);
    }

    private ClubRegistration saveReviewed(String clubName, LocalDateTime reviewedAt) {
        ClubRegistration registration = saveCentralRegistration(clubName);
        registration.markReviewed(reviewedAt);
        ClubRegistration saved = clubRegistrationRepository.save(registration);
        // 심사가 끝난 신청의 동아리는 승인 대기가 아니다 — 픽스처 동아리는 승인 대기로 만들어진다.
        setClubStatus(saved.getClubId(), "REJECTED");
        return saved;
    }

    private void setClubStatus(Long clubId, String clubStatus) {
        jdbcTemplate.update("UPDATE club SET status = ? WHERE id = ?", clubStatus, clubId);
    }

    private void softDeleteClub(Long clubId) {
        jdbcTemplate.update("UPDATE club SET deleted_at = ? WHERE id = ?", Timestamp.valueOf(LocalDateTime.now()), clubId);
    }

    private ClubRegistration saveCentralRegistration(String clubName) {
        Club club = clubRepository.save(ClubFixture.academic(clubName));
        return clubRegistrationRepository.save(ClubRegistration.submit(club.getId(), requester.getId(), true, 25, 25,
                SEED_CIPHERTEXT, true, BYLAWS, true, true, true, LocalDateTime.now()));
    }

    private Map<String, Object> row(Long registrationId) {
        return jdbcTemplate.queryForMap("SELECT encrypted_details, pii_purged_at, bylaws_text, member_count "
                + "FROM club_registration WHERE id = ?", registrationId);
    }

    private ScheduledJobRun purgeRun() {
        return scheduledJobRunRepository.findById(MonitoredJob.CLUB_REGISTRATION_PURGE.name()).orElseThrow();
    }
}
