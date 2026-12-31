package com.duing.domain.clubregistration.job;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.clubregistration.service.ClubRegistrationRetentionPolicy;
import com.duing.global.jobrun.JobRunOutcome;
import com.duing.global.jobrun.JobRunRecorder;
import com.duing.global.jobrun.MonitoredJob;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.time.ZonedDateTime;
import java.util.TimeZone;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.scheduling.support.CronExpression;
import org.springframework.transaction.PlatformTransactionManager;

/**
 * 파기 기준시각의 타임존 regime 과 실행 기록(PiiRetentionJobCutoffTest 전례). 드리프트는 JVM 기본 존이 KST 가 아닐 때만 드러나
 * 각 테스트가 기본 존을 UTC 로 잠시 바꾼다. mock 트랜잭션 매니저면 TransactionTemplate 이 콜백을 그대로 실행한다.
 */
@ExtendWith(MockitoExtension.class)
class ClubRegistrationPurgeJobCutoffTest {

    /** UTC 2026-09-07 20:00 = KST 2026-09-08 05:00 — 날짜와 시각이 존에 따라 갈리는 순간. */
    private static final Instant NOW = Instant.parse("2026-09-07T20:00:00Z");
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");
    private static final Clock SEOUL_CLOCK = Clock.fixed(NOW, SEOUL);

    @Mock ClubRegistrationRepository clubRegistrationRepository;
    @Mock PlatformTransactionManager platformTransactionManager;
    @Mock JobRunRecorder jobRunRecorder;

    private TimeZone originalDefaultZone;

    @BeforeEach
    void rememberDefaultZone() {
        originalDefaultZone = TimeZone.getDefault();
    }

    @AfterEach
    void restoreDefaultZone() {
        TimeZone.setDefault(originalDefaultZone);
    }

    @Test
    @DisplayName("파기 기준시각은 JVM 기본 존이 UTC 여도 KST 벽시계가 아니라 저장 존(UTC) 벽시계에서 45일을 뺀 값이고, 파기 건수를 성공으로 기록한다")
    void cutoffUsesSystemWallClockAndRecordsSuccess() {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        when(clubRegistrationRepository.purgeExpired(any(), any())).thenReturn(3);

        job().run();

        // 저장 존(UTC) 벽시계 2026-09-07T20:00. KST 벽시계(09-08T05:00)로 계산했다면 9시간 늦은 값이 된다.
        LocalDateTime systemNow = LocalDateTime.ofInstant(NOW, ZoneOffset.UTC);
        verify(clubRegistrationRepository).purgeExpired(systemNow.minusDays(45), systemNow);
        verify(jobRunRecorder).record(MonitoredJob.CLUB_REGISTRATION_PURGE, NOW, JobRunOutcome.SUCCESS, 3, 0);
    }

    @Test
    @DisplayName("파기 중 예외가 나면 실패를 기록하고 같은 예외를 그대로 내보낸다")
    void recordsFailureAndRethrows() {
        IllegalStateException purgeFailure = new IllegalStateException("주입된 파기 실패");
        when(clubRegistrationRepository.purgeExpired(any(), any())).thenThrow(purgeFailure);

        assertThatThrownBy(() -> job().run()).isSameAs(purgeFailure);

        verify(jobRunRecorder).record(MonitoredJob.CLUB_REGISTRATION_PURGE, NOW, JobRunOutcome.FAILED, 0, 0);
    }

    @Test
    @DisplayName("크론은 한국 시간 매일 04:45 이고, 총동연 화면의 파기 예정 시각 계산과 같은 시각이다")
    void cronMatchesPurgeRunTime() throws NoSuchMethodException {
        Scheduled scheduled = ClubRegistrationPurgeJob.class.getMethod("run").getAnnotation(Scheduled.class);
        assertThat(scheduled.zone()).isEqualTo("Asia/Seoul");

        CronExpression cron = CronExpression.parse(scheduled.cron());
        ZonedDateTime firstRun = cron.next(ZonedDateTime.of(2026, 12, 15, 0, 0, 0, 0, SEOUL));

        assertThat(firstRun.toLocalTime()).isEqualTo(ClubRegistrationRetentionPolicy.PURGE_RUN_TIME);
        assertThat(cron.next(firstRun)).isEqualTo(firstRun.plusDays(1));
    }

    private ClubRegistrationPurgeJob job() {
        return new ClubRegistrationPurgeJob(SEOUL_CLOCK, clubRegistrationRepository, platformTransactionManager, jobRunRecorder);
    }
}
