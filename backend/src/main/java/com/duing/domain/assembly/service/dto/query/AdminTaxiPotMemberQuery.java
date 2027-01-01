package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyTaxiParticipant;
import com.fasterxml.jackson.annotation.JsonIgnore;
import java.time.Instant;
import java.time.LocalDateTime;

/** 재학생이면 학번만, 후원하는 졸업생이면 연락처만 찬다. */
public record AdminTaxiPotMemberQuery(@JsonIgnore Long potId, String role, String name, String studentId, String contact,
                                      boolean active, LocalDateTime joinedAt) {

    public AdminTaxiPotMemberQuery(Long potId, short seat, String name, String studentId, String contact, boolean active,
                                   Instant joinedAt) {
        this(potId, seat == AssemblyTaxiParticipant.CREATOR_SEAT ? "CREATOR" : "SPONSOR", name, studentId, contact, active,
                AssemblyTimes.toKst(joinedAt));
    }
}
