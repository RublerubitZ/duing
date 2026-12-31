package com.duing.domain.clubregistration.config;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/**
 * 동아리 등록 신청 명단 파기 크론을 활성화하는 설정 클래스. {@code duing.club-registration.purge.enabled=true} 일 때만
 * {@code @EnableScheduling} 으로 스케줄러를 켠다 — 다른 잡 설정의 스케줄러에 무임승차하지 않는다
 * ({@code RecruitmentAutoCloseJobConfig} 와 같은 격리 패턴). 다른 {@code @Scheduled} 잡은 자기 플래그로 격리돼 함께 깨우지 않는다.
 */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "duing.club-registration.purge", name = "enabled", havingValue = "true")
public class ClubRegistrationPurgeJobConfig {
}
