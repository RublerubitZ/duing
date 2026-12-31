package com.duing.common;

import java.time.Clock;
import java.time.Instant;
import java.time.InstantSource;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.concurrent.atomic.AtomicReference;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Primary;

/**
 * 테스트 도중 '오늘'(Asia/Seoul)을 바꿀 수 있는 공용 시계 설정 — 날짜 경계를 넘나드는 테스트가 {@code @Import} 하고
 * 이 빈을 주입받아 {@link #setToday} 로 옮긴다.
 *
 * <p>클래스마다 중첩 설정을 두지 않는 이유는 {@link FixedClockConfig} 와 같다(컨텍스트 캐시 공유). 컨텍스트를 나눠 쓰므로
 * 앞 테스트가 옮긴 날짜가 남는다 — {@code @BeforeEach} 에서 반드시 초기화한다.
 */
@TestConfiguration
public class MutableClockConfig {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    // 초깃값은 컨텍스트 기동 중에 시계를 읽는 빈을 위한 것이다.
    private final AtomicReference<Instant> now = new AtomicReference<>(startOfDay(FixedClockConfig.TODAY));

    @Bean
    @Primary
    Clock mutableClock() {
        InstantSource currentInstant = now::get;
        return currentInstant.withZone(SEOUL);
    }

    /** '오늘'을 그날 0시(서울)로 옮긴다. */
    public void setToday(LocalDate today) {
        now.set(startOfDay(today));
    }

    private static Instant startOfDay(LocalDate date) {
        return date.atStartOfDay(SEOUL).toInstant();
    }
}
