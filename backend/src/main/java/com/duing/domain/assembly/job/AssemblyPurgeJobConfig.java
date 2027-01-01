package com.duing.domain.assembly.job;

import org.springframework.boot.autoconfigure.condition.ConditionalOnProperty;
import org.springframework.context.annotation.Configuration;
import org.springframework.scheduling.annotation.EnableScheduling;

/** 다른 잡의 스케줄러에 기대지 않고 자기 플래그로 켠다({@code UploadPurgeJobConfig} 와 같은 구조). */
@Configuration
@EnableScheduling
@ConditionalOnProperty(prefix = "duing.assembly.purge", name = "enabled", havingValue = "true")
public class AssemblyPurgeJobConfig {
}
