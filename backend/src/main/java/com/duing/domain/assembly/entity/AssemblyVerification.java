package com.duing.domain.assembly.entity;

import com.duing.domain.assembly.exception.AssemblyException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 회원가입 없이 택시팟을 쓰기 위한 재학생 인증. 토큰은 신청할 때 발급하고 승인은 상태만 바꾼다. */
@Getter
@Entity
@Table(name = "assembly_verification")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyVerification {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, length = 30)               private String name;
    @Column(name = "student_id", nullable = false, length = 8) private String studentId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)               private AssemblyRideDirection direction;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)               private AssemblyTransport transport;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)               private AssemblyVerificationStatus status;
    @Column(name = "token_hash", nullable = false, length = 64) private String tokenHash;
    @Column(name = "recovery_hash", nullable = false, length = 64) private String recoveryHash;
    @Column(name = "reject_reason", length = 100)        private String rejectReason;
    @Column(name = "reviewed_by")                        private Long reviewedBy;
    @Column(name = "reviewed_at")                        private Instant reviewedAt;
    @Column(name = "consented_at", nullable = false)     private Instant consentedAt;
    @Column(name = "created_at", nullable = false)       private Instant createdAt;

    public static AssemblyVerification request(String name, String studentId, AssemblyRideDirection direction,
                                               AssemblyTransport transport, String tokenHash, String recoveryHash, Instant now) {
        AssemblyVerification verification = new AssemblyVerification();
        verification.name = name.trim();
        verification.studentId = studentId;
        verification.direction = direction;
        verification.transport = transport;
        verification.status = AssemblyVerificationStatus.PENDING;
        verification.tokenHash = tokenHash;
        verification.recoveryHash = recoveryHash;
        verification.consentedAt = now;
        verification.createdAt = now;
        return verification;
    }

    public void approve(Long reviewerId, Instant now) {
        review(AssemblyVerificationStatus.APPROVED, reviewerId, now);
    }

    public void reject(Long reviewerId, String reason, Instant now) {
        review(AssemblyVerificationStatus.REJECTED, reviewerId, now);
        this.rejectReason = reason.trim();
    }

    private void review(AssemblyVerificationStatus nextStatus, Long reviewerId, Instant now) {
        assertPending();
        this.status = nextStatus;
        this.reviewedBy = reviewerId;
        this.reviewedAt = now;
    }

    public void assertPending() {
        if (status != AssemblyVerificationStatus.PENDING) {
            throw new AssemblyException.AlreadyReviewedException();
        }
    }

    public void rotateToken(String nextTokenHash) {
        this.tokenHash = nextTokenHash;
    }

    /** 쿠키를 잃고 다시 신청한 같은 학번 — 새 신청의 토큰·복구 코드를 이 승인 행으로 옮겨 참여 중인 택시팟을 잇는다. */
    public void takeOver(AssemblyVerification next, Long reviewerId, Instant now) {
        this.tokenHash = next.tokenHash;
        this.recoveryHash = next.recoveryHash;
        this.name = next.name;
        this.direction = next.direction;
        this.transport = next.transport;
        this.reviewedBy = reviewerId;
        this.reviewedAt = now;
    }

    public boolean isApproved() {
        return status == AssemblyVerificationStatus.APPROVED;
    }
}
