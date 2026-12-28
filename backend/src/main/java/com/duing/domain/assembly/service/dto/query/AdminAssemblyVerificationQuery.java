package com.duing.domain.assembly.service.dto.query;

import com.duing.domain.assembly.entity.AssemblyVerification;
import java.time.LocalDateTime;

public record AdminAssemblyVerificationQuery(Long id, String name, String studentId, String direction, String transport, String status, String rejectReason,
                                             boolean hasPhoto, LocalDateTime createdAt, LocalDateTime reviewedAt,
                                             String reviewedByName) {

    public static AdminAssemblyVerificationQuery of(AssemblyVerification verification, boolean hasPhoto,
                                                    String reviewedByName) {
        return new AdminAssemblyVerificationQuery(verification.getId(), verification.getName(), verification.getStudentId(),
                verification.getDirection().name(), verification.getTransport().name(),
                verification.getStatus().name(), verification.getRejectReason(), hasPhoto,
                AssemblyTimes.toKst(verification.getCreatedAt()), AssemblyTimes.toKst(verification.getReviewedAt()),
                reviewedByName);
    }
}
