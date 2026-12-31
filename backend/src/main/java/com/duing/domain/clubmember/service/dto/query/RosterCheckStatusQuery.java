package com.duing.domain.clubmember.service.dto.query;

import com.duing.domain.user.profilecheck.entity.Semester;
import java.time.LocalDate;

public record RosterCheckStatusQuery(
        boolean pending,
        Semester semester,
        LocalDate endsOn
) {
    /** 점검할 것이 없다 — 나머지 필드는 모두 null. */
    public static RosterCheckStatusQuery none() {
        return new RosterCheckStatusQuery(false, null, null);
    }
}
