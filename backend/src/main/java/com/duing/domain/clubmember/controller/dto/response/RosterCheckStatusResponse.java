package com.duing.domain.clubmember.controller.dto.response;

import com.duing.domain.clubmember.service.dto.query.RosterCheckStatusQuery;
import com.duing.domain.user.profilecheck.entity.Semester;
import java.time.LocalDate;

public record RosterCheckStatusResponse(
        boolean pending,
        Integer semesterYear,
        Integer semesterTerm,
        LocalDate endsOn
) {
    public static RosterCheckStatusResponse from(RosterCheckStatusQuery query) {
        Semester semester = query.semester();
        return new RosterCheckStatusResponse(
                query.pending(),
                semester == null ? null : semester.year(),
                semester == null ? null : semester.term(),
                query.endsOn());
    }
}
