package com.duing.domain.assembly.service.dto.query;

import java.time.Instant;
import java.time.LocalDateTime;
import java.time.ZoneId;

/** 처리 시각(Instant)을 응답용 KST 벽시계로 바꾼다. */
final class AssemblyTimes {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    private AssemblyTimes() {
    }

    static LocalDateTime toKst(Instant instant) {
        return instant == null ? null : LocalDateTime.ofInstant(instant, SEOUL);
    }
}
