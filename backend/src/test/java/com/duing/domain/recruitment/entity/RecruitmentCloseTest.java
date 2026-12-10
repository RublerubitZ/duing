package com.duing.domain.recruitment.entity;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.fixture.ClubFixture;
import com.duing.domain.recruitment.exception.RecruitmentException;
import java.time.LocalDate;
import java.time.LocalDateTime;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

/** 모집 마감 기록(#1583) — 마감은 상태·종료 시각과 함께 경로·마감한 사람을 한 번에 남긴다. */
class RecruitmentCloseTest {

    // 엔티티 단위 테스트라 '오늘'과 비교하지 않는다 — 고정 날짜여도 시한폭탄이 되지 않는다.
    private static final LocalDateTime CLOSED_AT = LocalDateTime.of(2026, 12, 10, 9, 0);
    private static final Long MANAGER_USER_ID = 7L;

    @Test
    @DisplayName("마감하면 상태·종료 시각·경로·마감한 사람이 함께 남는다")
    void closeRecordsRouteAndCloser() {
        Recruitment recruitment = openRecruitment();

        recruitment.close(CLOSED_AT, RecruitmentClosedVia.MANAGER, MANAGER_USER_ID);

        assertThat(recruitment.getStatus()).isEqualTo(RecruitmentStatus.CLOSED);
        assertThat(recruitment.getClosedAt()).isEqualTo(CLOSED_AT);
        assertThat(recruitment.getClosedVia()).isEqualTo(RecruitmentClosedVia.MANAGER);
        assertThat(recruitment.getClosedById()).isEqualTo(MANAGER_USER_ID);
    }

    @Test
    @DisplayName("자동 마감은 마감한 사람 없이 남는다")
    void autoCloseHasNoCloser() {
        Recruitment recruitment = openRecruitment();

        recruitment.close(CLOSED_AT, RecruitmentClosedVia.AUTO, null);

        assertThat(recruitment.getClosedVia()).isEqualTo(RecruitmentClosedVia.AUTO);
        assertThat(recruitment.getClosedById()).isNull();
    }

    @Test
    @DisplayName("경로 없이 마감할 수 없다 — 모집은 열린 채로 남는다")
    void closeWithoutRouteIsRejected() {
        Recruitment recruitment = openRecruitment();

        assertThatThrownBy(() -> recruitment.close(CLOSED_AT, null, MANAGER_USER_ID))
                .isInstanceOf(NullPointerException.class);
        assertThat(recruitment.getStatus()).isEqualTo(RecruitmentStatus.OPEN);
        assertThat(recruitment.getClosedAt()).isNull();
    }

    @Test
    @DisplayName("이미 마감된 모집은 다시 마감할 수 없고 처음 남긴 기록이 그대로다")
    void closingTwiceKeepsFirstRecord() {
        Recruitment recruitment = openRecruitment();
        recruitment.close(CLOSED_AT, RecruitmentClosedVia.MANAGER, MANAGER_USER_ID);

        assertThatThrownBy(() -> recruitment.close(CLOSED_AT.plusDays(1), RecruitmentClosedVia.AUTO, null))
                .isInstanceOf(RecruitmentException.RecruitmentAlreadyClosedException.class);
        assertThat(recruitment.getClosedAt()).isEqualTo(CLOSED_AT);
        assertThat(recruitment.getClosedVia()).isEqualTo(RecruitmentClosedVia.MANAGER);
        assertThat(recruitment.getClosedById()).isEqualTo(MANAGER_USER_ID);
    }

    private Recruitment openRecruitment() {
        return Recruitment.create(ClubFixture.academic("마감기록동아리"), "2026 겨울 모집", "내용",
                LocalDate.of(2026, 12, 1), LocalDate.of(2026, 12, 31), 10);
    }
}
