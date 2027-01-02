package com.duing.domain.facility.config;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.junit.jupiter.api.Assertions.assertTimeoutPreemptively;

import com.duing.domain.facility.service.FacilityCrawlService;
import java.time.Duration;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.RejectedExecutionException;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicBoolean;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.context.annotation.AnnotationConfigApplicationContext;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

class FacilityRefreshAsyncConfigTest {

    private final CountDownLatch releaseRunningCrawls = new CountDownLatch(1);
    private AnnotationConfigApplicationContext context;
    private ThreadPoolTaskExecutor executor;

    @BeforeEach
    void setUp() {
        context = new AnnotationConfigApplicationContext(FacilityRefreshAsyncConfig.class);
        executor = context.getBean(ThreadPoolTaskExecutor.class);
    }

    @AfterEach
    void tearDown() {
        releaseRunningCrawls.countDown();
        context.close();
    }

    /** 끝나지 않는 수집으로 스레드를 채운다 — 테스트가 깨져도 5초 뒤 스스로 풀린다. */
    private void occupyThreads(int crawlCount) throws InterruptedException {
        CountDownLatch crawlsStarted = new CountDownLatch(crawlCount);
        for (int crawl = 0; crawl < crawlCount; crawl++) {
            executor.execute(() -> {
                crawlsStarted.countDown();
                try {
                    releaseRunningCrawls.await(5, TimeUnit.SECONDS);
                } catch (InterruptedException interrupted) {
                    Thread.currentThread().interrupt();
                }
            });
        }
        assertThat(crawlsStarted.await(3, TimeUnit.SECONDS)).isTrue();
    }

    @Test
    @DisplayName("뒤 갱신이 동시 수집 상한만큼 돌고 있으면 그다음 갱신은 줄 세우지 않고 거절한다")
    void refreshBeyondLimitIsRejectedWithoutQueueing() throws InterruptedException {
        occupyThreads(FacilityCrawlService.ON_DEMAND_MAX_CONCURRENT);
        AtomicBoolean rejectedRefreshRan = new AtomicBoolean(false);

        assertThatThrownBy(() -> executor.execute(() -> rejectedRefreshRan.set(true)))
                .isInstanceOf(RejectedExecutionException.class);

        assertThat(executor.getQueueSize()).isZero();
        assertThat(executor.getPoolSize()).isEqualTo(FacilityCrawlService.ON_DEMAND_MAX_CONCURRENT);
        assertThat(rejectedRefreshRan).isFalse();
    }

    // 진행 중 수집은 5초 뒤에야 풀린다 — 정지 단계나 소멸 단계가 기다리면 3초를 넘는다.
    @Test
    @DisplayName("학교 응답에 매달린 뒤 갱신이 있어도 서버 종료는 기다리지 않는다")
    void contextCloseDoesNotWaitForRunningRefresh() throws InterruptedException {
        occupyThreads(1);

        assertTimeoutPreemptively(Duration.ofSeconds(3), context::close);
    }
}
