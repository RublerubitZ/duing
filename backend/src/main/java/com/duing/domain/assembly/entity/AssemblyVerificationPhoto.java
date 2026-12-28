package com.duing.domain.assembly.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.PostLoad;
import jakarta.persistence.PostPersist;
import jakarta.persistence.Table;
import jakarta.persistence.Transient;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.springframework.data.domain.Persistable;

/** 학생증 사진 — 승인·거절하는 트랜잭션에서 지운다. 목록 조회에 딸려 오지 않게 인증 행과 나눴다. */
@Getter
@Entity
@Table(name = "assembly_verification_photo")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyVerificationPhoto implements Persistable<Long> {

    @Id
    @Column(name = "verification_id")               private Long verificationId;
    @Column(name = "content_type", nullable = false, length = 20) private String contentType;
    @Column(nullable = false, columnDefinition = "BYTEA") private byte[] content;
    @Transient                                      private boolean stored;

    public static AssemblyVerificationPhoto create(Long verificationId, String contentType, byte[] content) {
        AssemblyVerificationPhoto photo = new AssemblyVerificationPhoto();
        photo.verificationId = verificationId;
        photo.contentType = contentType;
        photo.content = content;
        return photo;
    }

    @Override
    public Long getId() {
        return verificationId;
    }

    @Override
    public boolean isNew() {
        return !stored;
    }

    @PostLoad
    @PostPersist
    void markStored() {
        this.stored = true;
    }
}
