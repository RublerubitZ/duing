package com.duing.domain.assembly.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

/** 졸업생의 후원 의사 표시 — 택시팟과 묶이지 않고 인원만 센다. 브라우저마다 한 번이다. */
@Getter
@Entity
@Table(name = "assembly_sponsor_intent")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblySponsorIntent {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "token_hash", nullable = false, length = 64) private String tokenHash;
    @Column(name = "created_at", nullable = false)              private Instant createdAt;

    public static AssemblySponsorIntent create(String tokenHash, Instant createdAt) {
        AssemblySponsorIntent intent = new AssemblySponsorIntent();
        intent.tokenHash = tokenHash;
        intent.createdAt = createdAt;
        return intent;
    }
}
