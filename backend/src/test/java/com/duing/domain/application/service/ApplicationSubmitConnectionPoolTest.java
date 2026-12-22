package com.duing.domain.application.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubStaffFixture;
import com.duing.common.fixture.ClubStaffFixture.Staff;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.application.service.dto.command.SubmitApplicationCommand;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.event.ApplicationSubmittedEvent;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.repository.UserRepository;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.transaction.event.TransactionPhase;
import org.springframework.transaction.event.TransactionalEventListener;

/**
 * 연결 풀 크기만큼 지원서가 동시에 커밋돼도 접수 알림 때문에 서로의 연결을 기다리지 않는지 본다.
 *
 * <p>판별 기준은 소요 시간이다 — 알림 리스너가 예외를 삼키므로 연결이 고갈돼도 제출은 connection-timeout 뒤에 전부 성공한다.
 * 풀은 3 보다 줄이지 않는다(Flyway 가 기동 때 연결 3개를 연다). 전용 컨텍스트라 끝나면 닫아 연결을 돌려준다.
 */
@Import({TestcontainersConfiguration.class, ApplicationSubmitConnectionPoolTest.CommitGateConfig.class})
@SpringBootTest(properties = {
        "spring.datasource.hikari.maximum-pool-size=" + ApplicationSubmitConnectionPoolTest.POOL_SIZE,
        "spring.datasource.hikari.connection-timeout=10000"
})
@DirtiesContext
class ApplicationSubmitConnectionPoolTest extends IntegrationTestBase {

    static final int POOL_SIZE = 3;

    @Autowired private ApplicationService applicationService;
    @Autowired private ApplicationRepository applicationRepository;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private RecruitmentRepository recruitmentRepository;
    @Autowired private ClubRepository clubRepository;
    @Autowired private ClubMemberRepository clubMemberRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private Clock clock;
    @Autowired private CommitGate commitGate;

    private final ExecutorService submitters = Executors.newFixedThreadPool(POOL_SIZE);

    @AfterEach
    void shutDownSubmitters() {
        submitters.shutdownNow();
    }

    @Test
    @DisplayName("연결 풀 크기만큼 지원서가 동시에 제출돼도 연결을 기다리지 않고 곧바로 끝나며, 운영진 접수 알림도 남는다")
    void simultaneousSubmissionsAsManyAsPoolSizeDoNotStarve() throws Exception {
        Staff staff = ClubStaffFixture.saveWithStaff(clubRepository, userRepository, clubMemberRepository);
        LocalDate today = LocalDate.now(clock);
        Recruitment recruitment = recruitmentRepository.save(Recruitment.create(
                staff.club(), "동시제출모집", null, today.minusDays(1), today.plusDays(7), 10));

        List<Future<Long>> submissions = new ArrayList<>();
        for (int submitter = 0; submitter < POOL_SIZE; submitter++) {
            Long applicantId = userRepository.save(UserFixture.unique()).getId();
            submissions.add(submitters.submit(() -> {
                applicationService.submit(new SubmitApplicationCommand(
                        recruitment.getId(), applicantId, List.of(), null));
                return System.nanoTime();
            }));
        }
        long lastFinishedAt = Long.MIN_VALUE;
        for (Future<Long> submission : submissions) {
            lastFinishedAt = Math.max(lastFinishedAt, submission.get(60, TimeUnit.SECONDS));
        }

        assertThat(Duration.ofNanos(lastFinishedAt - commitGate.openedAt))
                .as("모두 연결을 쥔 채 커밋을 시작한 시점부터 마지막 제출이 끝날 때까지")
                .isLessThan(Duration.ofSeconds(5));
        assertThat(applicationRepository.countByRecruitmentId(recruitment.getId())).isEqualTo(POOL_SIZE);
        awaitApplicationSubmittedNotifications();
        assertThat(notificationRepository.findAll()).extracting(Notification::getUserId)
                .containsExactlyInAnyOrder(staff.leader().getId(), staff.officer().getId());
    }

    /** 제출이 모두 연결을 하나씩 쥔 채 커밋 직전에 모일 때까지 붙잡는다. */
    static class CommitGate {

        private volatile long openedAt;
        private final CyclicBarrier allHoldingConnection =
                new CyclicBarrier(POOL_SIZE, () -> openedAt = System.nanoTime());

        @TransactionalEventListener(phase = TransactionPhase.BEFORE_COMMIT)
        public void awaitOthers(ApplicationSubmittedEvent event) throws Exception {
            allHoldingConnection.await(20, TimeUnit.SECONDS);
        }
    }

    @TestConfiguration(proxyBeanMethods = false)
    static class CommitGateConfig {

        @Bean
        CommitGate commitGate() {
            return new CommitGate();
        }
    }
}
