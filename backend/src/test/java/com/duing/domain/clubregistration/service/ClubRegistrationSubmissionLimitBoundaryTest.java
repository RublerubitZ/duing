package com.duing.domain.clubregistration.service;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.FixedClockConfig;
import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubRegistrationFixture;
import com.duing.domain.clubregistration.exception.ClubRegistrationException;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.time.TimeMapper;
import java.time.Clock;
import java.time.LocalDateTime;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 24시간 제출 상한의 경계(createdAt > now - 24h). 시스템 시계로는 제출 시점의 기준시각과 같은 created_at 을 만들 수 없어
 * 고정 시계(FixedClockConfig)를 쓴다 — 그래야 '정확히 24시간 전' 행이 기준시각과 같아져 > 와 >= 가 갈린다.
 */
@Import({TestcontainersConfiguration.class, FixedClockConfig.class})
@SpringBootTest
class ClubRegistrationSubmissionLimitBoundaryTest extends IntegrationTestBase {

    @Autowired UserRepository userRepository;
    @Autowired ClubRegistrationService clubRegistrationService;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired Clock clock;

    private User requester;

    @BeforeEach
    void submitAndCancelFiveTimes() {
        requester = userRepository.save(ClubRegistrationFixture.student("20261001"));
        for (int attempt = 1; attempt <= 5; attempt++) {
            clubRegistrationService.submit(
                    ClubRegistrationFixture.college("밴드" + attempt, 7).toCommand(requester.getId()));
            clubRegistrationService.cancelMine(requester.getId());
        }
    }

    @Test
    @DisplayName("정확히 24시간 전에 낸 신청은 횟수에 들지 않아 6번째 신청이 접수된다")
    void submissionExactlyTwentyFourHoursAgoDoesNotCount() {
        moveOldestSubmissionTo(TimeMapper.systemNow(clock).minusHours(24));

        assertThatCode(() -> clubRegistrationService.submit(
                ClubRegistrationFixture.college("여섯번째밴드", 7).toCommand(requester.getId())))
                .doesNotThrowAnyException();
    }

    @Test
    @DisplayName("24시간에서 1분 모자란 때에 낸 신청은 횟수에 들어 6번째 신청이 막힌다")
    void submissionTwentyFourHoursMinusOneMinuteAgoCounts() {
        moveOldestSubmissionTo(TimeMapper.systemNow(clock).minusHours(24).plusMinutes(1));

        assertThatThrownBy(() -> clubRegistrationService.submit(
                ClubRegistrationFixture.college("여섯번째밴드", 7).toCommand(requester.getId())))
                .isInstanceOf(ClubRegistrationException.SubmissionLimitExceeded.class);
    }

    private void moveOldestSubmissionTo(LocalDateTime createdAt) {
        jdbcTemplate.update("UPDATE club_registration SET created_at = ? WHERE id = "
                        + "(SELECT MIN(id) FROM club_registration WHERE requester_user_id = ?)",
                createdAt, requester.getId());
    }
}
