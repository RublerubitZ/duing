package com.duing.domain.facility.config;

import com.duing.domain.facility.service.FacilityCrawlService;
import java.util.concurrent.ThreadPoolExecutor;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/**
 * 공개 시설 조회가 저장본을 먼저 준 뒤 학교 수집을 돌리는 전용 실행기
 * ({@link FacilityCrawlService#serveStaleWhileRefreshing}). 수집 한 번이 최대 약 16.5초라 다른 실행기를 빌려 쓰지 않는다.
 *
 * <p>큐가 없다 — 스레드(온디맨드 동시 수집 상한과 같은 수)가 다 차면 조용히 버리고, 다음 조회가 다시 맡긴다.
 *
 * <p>종료 때 기다리지 않는다(다른 실행기와 달리 2~5초 대기가 없어 deploy/docker-compose.yml 의 stop_grace_period 합산에
 * 더할 것이 없다) — 수집은 룸 단위로 원자 반영돼 도중에 끊겨도 저장본이 남는다. {@code waitForTasksToCompleteOnShutdown} 을
 * false 로 두면 오히려 정지 단계가 진행 중 수집을 기다린다(ClubLogoThumbnailAsyncConfig 참고).
 */
@Configuration
public class FacilityRefreshAsyncConfig {

    @Bean
    public ThreadPoolTaskExecutor facilityRefreshTaskExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(0);
        executor.setMaxPoolSize(FacilityCrawlService.ON_DEMAND_MAX_CONCURRENT);
        executor.setQueueCapacity(0);
        executor.setThreadNamePrefix("facility-refresh-");
        executor.setRejectedExecutionHandler(new ThreadPoolExecutor.DiscardPolicy());
        executor.setWaitForTasksToCompleteOnShutdown(true);
        return executor;
    }
}
