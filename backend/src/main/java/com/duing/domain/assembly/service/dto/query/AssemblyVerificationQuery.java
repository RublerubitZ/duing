package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyVerification;

/** 내 인증 상태. 쿠키가 없거나 맞는 신청이 없으면 {@code NONE}. */
public record AssemblyVerificationQuery(String status, String maskedName, String rejectReason) {

    public static AssemblyVerificationQuery none() {
        return new AssemblyVerificationQuery("NONE", null, null);
    }

    public static AssemblyVerificationQuery from(AssemblyVerification verification) {
        return new AssemblyVerificationQuery(verification.getStatus().name(), mask(verification.getName()),
                verification.getRejectReason());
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
