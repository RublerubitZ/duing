package com.duing.domain.clubregistration.service;

import com.duing.global.time.TimeMapper;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.Period;
import java.time.ZoneId;
import java.time.ZonedDateTime;

/**
 * 동아리 등록 신청 명단·지도교수의 보관기간(스펙 §7-6·§9). 파기 잡과 총동연 화면의 '파기 예정일'이 이 값 하나를 쓴다 —
 * 설정값으로 빼면 두 곳이 어긋날 수 있어 코드 상수로 둔다(처리방침 3조의 45일과 같아야 한다).
 */
public final class ClubRegistrationRetentionPolicy {

    public static final Period RETENTION_PERIOD = Period.ofDays(45);
    /** 파기 잡 실행 시각(KST) — ClubRegistrationPurgeJob 의 크론과 같아야 한다. */
    public static final LocalTime PURGE_RUN_TIME = LocalTime.of(4, 45);

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    private ClubRegistrationRetentionPolicy() {
    }

    /**
     * 심사(또는 취소) 시각 뒤 실제로 파기되는 실행 시각. 잡은 '실행 시각 − 45일' 보다 이른 행만 지우므로(strict)
     * closedAt + 45일 보다 늦은 첫 04:45(KST)다. closedAt 은 system regime 벽시계(TIMEZONE.md).
     */
    public static Instant purgeScheduledAt(LocalDateTime closedAt) {
        Instant eligibleAfter = TimeMapper.systemWallClockToInstant(closedAt.plus(RETENTION_PERIOD));
        ZonedDateTime sameDayRun = eligibleAfter.atZone(SEOUL).toLocalDate().atTime(PURGE_RUN_TIME).atZone(SEOUL);
        return sameDayRun.toInstant().isAfter(eligibleAfter)
                ? sameDayRun.toInstant()
                : sameDayRun.plusDays(1).toInstant();
    }
}
