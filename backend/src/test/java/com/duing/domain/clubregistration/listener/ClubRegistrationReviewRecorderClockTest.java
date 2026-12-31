package com.duing.domain.clubregistration.listener;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.clubregistration.entity.ClubRegistration;
import com.duing.domain.clubregistration.event.ClubRegistrationResult;
import com.duing.domain.clubregistration.event.ClubRegistrationReviewedEvent;
import com.duing.domain.clubregistration.repository.ClubRegistrationRepository;
import com.duing.global.monitoring.event.ClubStatusChangedEvent;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.time.ZoneOffset;
import java.util.Optional;
import java.util.TimeZone;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.ArgumentCaptor;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.context.ApplicationEventPublisher;

/**
 * 심사 시각의 타임존 regime(PiiRetentionJobCutoffTest 전례) — 드리프트는 JVM 기본 존이 KST 가 아닐 때만 드러나
 * 기본 존을 UTC 로 잠시 바꾸고 고정 seoulClock 을 넣는다.
 */
@ExtendWith(MockitoExtension.class)
class ClubRegistrationReviewRecorderClockTest {

    /** UTC 2026-09-07 20:00 = KST 2026-09-08 05:00 — 날짜와 시각이 존에 따라 갈리는 순간. */
    private static final Instant NOW = Instant.parse("2026-09-07T20:00:00Z");
    private static final Clock SEOUL_CLOCK = Clock.fixed(NOW, ZoneId.of("Asia/Seoul"));

    @Mock ClubRegistrationRepository clubRegistrationRepository;
    @Mock ApplicationEventPublisher eventPublisher;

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
    @DisplayName("심사 시각은 JVM 기본 존이 UTC 여도 KST 벽시계가 아니라 저장 존(UTC) 벽시계로 기록되고, 결과 이벤트도 같은 값을 싣는다")
    void reviewedAtUsesSystemWallClock() {
        TimeZone.setDefault(TimeZone.getTimeZone("UTC"));
        ClubRegistration registration = ClubRegistration.submit(7L, 3L, false, 12, 1, null, false,
                null, false, false, false, LocalDateTime.of(2026, 9, 1, 10, 0));
        when(clubRegistrationRepository.findByClubIdForUpdate(7L)).thenReturn(Optional.of(registration));

        new ClubRegistrationReviewRecorder(clubRegistrationRepository, eventPublisher, SEOUL_CLOCK)
                .onClubStatusChanged(new ClubStatusChangedEvent(
                        7L, "시계확인동아리", ClubStatus.PENDING_APPROVAL, ClubStatus.ACTIVE, 99L));

        // 저장 존(UTC) 벽시계 2026-09-07T20:00. KST 벽시계(09-08T05:00)로 기록했다면 9시간 늦은 값이 된다.
        LocalDateTime expected = LocalDateTime.ofInstant(NOW, ZoneOffset.UTC);
        assertThat(registration.getReviewedAt()).isEqualTo(expected);
        ArgumentCaptor<ClubRegistrationReviewedEvent> published = ArgumentCaptor.forClass(ClubRegistrationReviewedEvent.class);
        verify(eventPublisher).publishEvent(published.capture());
        assertThat(published.getValue().reviewedAt()).isEqualTo(expected);
        assertThat(published.getValue().result()).isEqualTo(ClubRegistrationResult.APPROVED);
    }
}
