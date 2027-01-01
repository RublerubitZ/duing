package com.duing.domain.assembly.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 학생증·영수증·총회 현장 사진 — 승인·거절하는 트랜잭션에서 지운다. 목록 조회에 딸려 오지 않게 인증 행과 나눴다. */
@Getter
@Entity
@Table(name = "assembly_verification_photo")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyVerificationPhoto {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "verification_id", nullable = false)   private Long verificationId;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)                private AssemblyPhotoKind kind;
    @Column(name = "content_type", nullable = false, length = 20) private String contentType;
    @Column(nullable = false, columnDefinition = "BYTEA") private byte[] content;

    public static AssemblyVerificationPhoto create(Long verificationId, AssemblyPhotoKind kind, String contentType,
                                                   byte[] content) {
        AssemblyVerificationPhoto photo = new AssemblyVerificationPhoto();
        photo.verificationId = verificationId;
        photo.kind = kind;
        photo.contentType = contentType;
        photo.content = content;
        return photo;
    }
}
