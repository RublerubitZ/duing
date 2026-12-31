package com.duing.domain.clubregistration.job;

import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.domain.clubregistration.service.ClubRegistrationRetentionPolicy;
import com.duing.global.jobrun.JobRunOutcome;
import com.duing.global.jobrun.JobRunRecorder;
import com.duing.global.jobrun.MonitoredJob;
import com.duing.global.time.TimeMapper;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 동아리 등록 신청 명단·지도교수 파기(스펙 §7-6, 처리방침 3조) — 매일 04:45(Asia/Seoul) 심사(승인·반려) 또는 취소 뒤
 * 45일이 지난 신청 자료의 암호문을 지운다. 04:30 PII 잡·04:40 문의 잡·04:50 세션 정리 잡과 겹치지 않는 시각이다.
 *
 * <p>보관기간은 설정이 아니라 {@link ClubRegistrationRetentionPolicy#RETENTION_PERIOD} 다 — 총동연 화면의 '파기 예정일'과 같은 값을
 * 써야 해서 0·음수 오설정이 생길 수 없다. 칸이 system regime 이라 기준시각도 저장 존 벽시계로 만든다(PiiRetentionJob 전례 —
 * seoulClock 벽시계를 그대로 쓰면 운영 JVM=UTC 에서 9시간 일찍 지운다). 끝날 때 총동연 홈 '자동 작업' 카드용 기록을 남긴다.
 */
@Slf4j
@Component
@ConditionalOnProperty(prefix = "duing.club-registration.purge", name = "enabled", havingValue = "true")
public class ClubRegistrationPurgeJob {

    private final Clock clock;
    private final ClubRegistrationRepository clubRegistrationRepository;
    /** 벌크 UPDATE 하나만 짧은 트랜잭션으로 연다 — 실행 기록은 JobRunRecorder 가 따로 남긴다(파기가 롤백돼도 FAILED 가 남게). */
    private final TransactionTemplate transactionTemplate;
    private final JobRunRecorder jobRunRecorder;

    public ClubRegistrationPurgeJob(Clock clock, ClubRegistrationRepository clubRegistrationRepository,
                                    PlatformTransactionManager platformTransactionManager, JobRunRecorder jobRunRecorder) {
        this.clock = clock;
        this.clubRegistrationRepository = clubRegistrationRepository;
        this.transactionTemplate = new TransactionTemplate(platformTransactionManager);
        this.jobRunRecorder = jobRunRecorder;
    }

    @Scheduled(cron = "0 45 4 * * *", zone = "Asia/Seoul")
    public void run() {
        Instant startedAt = Instant.now(clock);
        try {
            // 파기 시각도 같은 system regime 벽시계 — 무클럭 now() 와 같은 값이고 시계를 고정해 테스트할 수 있다.
            LocalDateTime systemNow = TimeMapper.systemNow(clock);
            LocalDateTime cutoff = systemNow.minus(ClubRegistrationRetentionPolicy.RETENTION_PERIOD);
            Integer purged = transactionTemplate.execute(status -> clubRegistrationRepository.purgeExpired(cutoff, systemNow));
            int purgedCount = purged == null ? 0 : purged;
            log.info("[등록 신청 명단 파기] purged={}, cutoff={}", purgedCount, cutoff);
            jobRunRecorder.record(MonitoredJob.CLUB_REGISTRATION_PURGE, startedAt, JobRunOutcome.SUCCESS, purgedCount, 0);
        } catch (RuntimeException purgeFailure) {
            jobRunRecorder.record(MonitoredJob.CLUB_REGISTRATION_PURGE, startedAt, JobRunOutcome.FAILED, 0, 0);
            throw purgeFailure;
        }
    }
}
