package com.duing.domain.assembly.job;

import com.duing.domain.assembly.repository.AssemblySponsorIntentRepository;
import com.duing.domain.assembly.repository.AssemblyTaxiPotRepository;
import com.duing.domain.assembly.repository.AssemblyVerificationRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/** 재학생 인증(이름·학번·남은 사진)과 택시팟을 만든 지 7일 뒤 행째 지운다 — 신청 화면에서 안내한 보유 기간이다. */
@Slf4j
@Component
@RequiredArgsConstructor
public class AssemblyPurgeJob {

    public static final Duration RETENTION = Duration.ofDays(7);

    private final AssemblyVerificationRepository verificationRepository;
    private final AssemblyTaxiPotRepository taxiPotRepository;
    private final AssemblySponsorIntentRepository sponsorIntentRepository;
    private final Clock seoulClock;

    @Value("${duing.assembly.purge.enabled:false}")
    private boolean enabled;

    @Scheduled(cron = "0 25 * * * *", zone = "Asia/Seoul")
    @Transactional
    public void run() {
        if (!enabled) {
            return;
        }
        purge();
    }

    @Transactional
    public void purge() {
        Instant cutoff = Instant.now(seoulClock).minus(RETENTION);
        int taxiPots = taxiPotRepository.purgeCreatedBefore(cutoff);
        sponsorIntentRepository.purgeCreatedBefore(cutoff);
        int verifications = verificationRepository.purgeCreatedBefore(cutoff);
        if (verifications + taxiPots > 0) {
            log.info("[학생총회 개인정보 파기] verifications={}, taxiPots={}, cutoff={}", verifications, taxiPots, cutoff);
        }
    }
}
