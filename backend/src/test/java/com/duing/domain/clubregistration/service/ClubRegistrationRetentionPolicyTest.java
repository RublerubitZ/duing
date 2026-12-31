package com.duing.domain.clubregistration.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.time.Instant;
import java.time.LocalDateTime;
import java.util.TimeZone;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/**
 * 파기 예정 시각 = (심사 시각 + 45일) 보다 늦은 첫 04:45 KST. 심사 시각은 저장 존(JVM 기본 존) 벽시계라
 * 각 테스트가 기본 존을 잠시 바꾼다(PiiRetentionJobCutoffTest 전례 — 순차 실행, 끝나면 복원).
 */
class ClubRegistrationRetentionPolicyTest {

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
    @DisplayName("운영(JVM=UTC)에서 심사 시각 + 45일이 KST 04:45 뒤면 다음 날 04:45(KST)가 파기 예정 시각이다")
    void schedulesNextDayWhenEligibleAfterRunTime() {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));

        // UTC 12-15 10:00(KST 19:00) + 45일 = KST 2027-01-29 19:00 → 다음 실행 KST 01-30 04:45 = UTC 01-29 19:45
        assertThat(ClubRegistrationRetentionPolicy.purgeScheduledAt(LocalDateTime.of(2026, 12, 15, 10, 0)))
                .isEqualTo(Instant.parse("2027-01-29T19:45:00Z"));
    }

    @Test
    @DisplayName("심사 시각 + 45일이 KST 04:45 전이면 그날 04:45(KST)가 파기 예정 시각이다")
    void schedulesSameDayWhenEligibleBeforeRunTime() {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));

        // UTC 12-14 19:00(KST 12-15 04:00) + 45일 = KST 2027-01-29 04:00 → 그날 04:45 = UTC 01-28 19:45
        assertThat(ClubRegistrationRetentionPolicy.purgeScheduledAt(LocalDateTime.of(2026, 12, 14, 19, 0)))
                .isEqualTo(Instant.parse("2027-01-28T19:45:00Z"));
    }

    @Test
    @DisplayName("심사 시각 + 45일이 정확히 KST 04:45 이면 그 실행은 지나치고(잡은 기준보다 이른 행만 지운다) 다음 날이다")
    void exactBoundaryMovesToNextDay() {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));

        assertThat(ClubRegistrationRetentionPolicy.purgeScheduledAt(LocalDateTime.of(2026, 12, 14, 19, 45)))
                .isEqualTo(Instant.parse("2027-01-29T19:45:00Z"));
    }

    @Test
    @DisplayName("JVM 기본 존이 KST 인 로컬에서도 같은 순간이면 같은 파기 예정 시각이 나온다")
    void sameInstantInSeoulDefaultZone() {
        TimeZone.setDefault(TimeZone.getTimeZone("Asia/Seoul"));

        // KST 12-15 04:00 = UTC 12-14 19:00 — 두 번째 테스트와 같은 순간
        assertThat(ClubRegistrationRetentionPolicy.purgeScheduledAt(LocalDateTime.of(2026, 12, 15, 4, 0)))
                .isEqualTo(Instant.parse("2027-01-28T19:45:00Z"));
    }
}
