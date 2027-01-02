package com.duing.domain.application.entity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.catchThrowable;

import java.util.List;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;

class ApplicationStatusTest {

    @Test
    @DisplayName("SUBMITTED / ON_HOLD / INTERVIEW_PENDING 는 active 상태로 분류된다")
    void activeStatuses() {
        assertThat(ApplicationStatus.SUBMITTED.isActive()).isTrue();
        assertThat(ApplicationStatus.ON_HOLD.isActive()).isTrue();
        assertThat(ApplicationStatus.INTERVIEW_PENDING.isActive()).isTrue();
        assertThat(ApplicationStatus.SUBMITTED.isTerminal()).isFalse();
        assertThat(ApplicationStatus.ON_HOLD.isTerminal()).isFalse();
        assertThat(ApplicationStatus.INTERVIEW_PENDING.isTerminal()).isFalse();
    }

    @Test
    @DisplayName("ACCEPTED / REJECTED 는 terminal 상태로 분류된다")
    void terminalStatuses() {
        assertThat(ApplicationStatus.ACCEPTED.isTerminal()).isTrue();
        assertThat(ApplicationStatus.REJECTED.isTerminal()).isTrue();
        assertThat(ApplicationStatus.ACCEPTED.isActive()).isFalse();
        assertThat(ApplicationStatus.REJECTED.isActive()).isFalse();
    }

    @Test
    @DisplayName("activeSet 은 isActive 술어의 파생이라 종결 상태를 제외한 전 상태를 담는다")
    void activeSetDerivesFromPredicate() {
        assertThat(ApplicationStatus.activeSet())
                .containsExactlyInAnyOrder(
                        ApplicationStatus.SUBMITTED, ApplicationStatus.ON_HOLD, ApplicationStatus.INTERVIEW_PENDING);
    }

    @ParameterizedTest
    @EnumSource(ApplicationStatus.class)
    @DisplayName("불합격은 면접 사용·마감 여부와 상관없이 결과가 없는 지원에만 줄 수 있다 — 일괄 불합격이 두 값을 보지 않는 근거")
    void rejectionRuleIgnoresInterviewAndClosed(ApplicationStatus from) {
        for (boolean useInterview : new boolean[]{true, false}) {
            for (boolean recruitmentClosed : new boolean[]{true, false}) {
                Application application = Application.submit(null, null, List.of());
                if (from != ApplicationStatus.SUBMITTED) {
                    application.transitionTo(from, from == ApplicationStatus.INTERVIEW_PENDING);
                }
                Throwable blocked = catchThrowable(() ->
                        application.transitionTo(ApplicationStatus.REJECTED, useInterview, recruitmentClosed));
                assertThat(blocked == null).as("면접 %s, 마감 %s", useInterview, recruitmentClosed).isEqualTo(from.isActive());
            }
        }
    }
}
