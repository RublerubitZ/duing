package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyRideDirection;
import com.duing.domain.assembly.entity.AssemblyVerification;

/** 내 인증 상태 — 방향마다 하나. */
public record AssemblyVerificationQuery(AssemblyRideDirection direction, String status, String maskedName, String rejectReason) {

    public static AssemblyVerificationQuery from(AssemblyVerification verification) {
        return new AssemblyVerificationQuery(verification.getDirection(), verification.getStatus().name(),
                mask(verification.getName()), verification.getRejectReason());
    }

    private static String mask(String name) {
        if (name.length() <= 1) {
            return name;
        }
        if (name.length() == 2) {
            return name.charAt(0) + "*";
        }
        return name.charAt(0) + "*".repeat(name.length() - 2) + name.charAt(name.length() - 1);
    }
}
