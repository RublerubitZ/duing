package com.duing.domain.notification.config;

import lombok.extern.slf4j.Slf4j;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.concurrent.ThreadPoolTaskExecutor;

/**
 * 지원서 접수 알림 전용 비동기 실행기 — {@code ApplicationSubmittedListener} 의 {@code @Async} 메서드만 이 풀에서 돈다.
 * {@code @EnableAsync} 는 {@code MonitoringAsyncConfig} 가 켠다.
 *
 * <p>AFTER_COMMIT 시점에는 제출 요청이 DB 연결을 아직 쥐고 있어, 같은 스레드에서 알림용 새 트랜잭션을 열면 요청 하나가 연결
 * 2개를 쓴다. 풀 크기만큼 제출이 겹치면 서로의 연결을 기다리다 함께 멈춘다. 단일 스레드라 알림이 더 쓰는 연결은 최대 1개다.
 *
 * <p>다른 실행기를 빌려 쓰지 않는다 — Slack 전송·재생성·이미지 작업에 알림이 밀린다. 큐(500)가 차면 버리고 WARN 만 남긴다
 * (CallerRuns 금지 — 위 교착이 되살아난다). 버려지거나 종료 때 끊긴 알림은 같은 날 같은 모집의 다음 제출이
 * 다시 만들고, 그날 뒤이은 제출이 없으면 유실된다(지원서는 지원 현황에 그대로 있다).
 */
@Slf4j
@Configuration
public class ApplicationSubmittedAsyncConfig {

    public static final String EXECUTOR_BEAN_NAME = "applicationSubmittedTaskExecutor";

    @Bean(EXECUTOR_BEAN_NAME)
    public ThreadPoolTaskExecutor applicationSubmittedTaskExecutor() {
        ThreadPoolTaskExecutor executor = new ThreadPoolTaskExecutor();
        executor.setCorePoolSize(1);
        executor.setMaxPoolSize(1);
        executor.setQueueCapacity(500);
        executor.setThreadNamePrefix("application-submitted-");
        executor.setRejectedExecutionHandler((rejectedTask, pool) ->
                log.warn("지원서 접수 알림 큐 포화(또는 종료 중) — 이번 알림을 버린다(같은 날 같은 모집의 다음 제출이 다시 만들고, 없으면 유실된다)."));
        executor.setWaitForTasksToCompleteOnShutdown(true);
        // 이 대기는 컨테이너 정지 유예(deploy/docker-compose.yml 의 stop_grace_period)의 합산에 들어 있다 — 바꾸면 그 값도 맞춘다.
        executor.setAwaitTerminationSeconds(2);
        return executor;
    }
}
