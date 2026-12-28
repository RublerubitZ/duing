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

@Getter
@Entity
@Table(name = "assembly_taxi_participant")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyTaxiParticipant {

    public static final short CREATOR_SEAT = 1;
    public static final short SPONSOR_SEAT = 2;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "pot_id", nullable = false)          private Long potId;
    @Column(nullable = false)                           private short seat;
    // 글을 올린 재학생이면 인증 id, 후원하는 졸업생이면 아래 세 칸 — 둘 중 하나만 찬다(chk_assembly_taxi_seat).
    @Column(name = "verification_id")                   private Long verificationId;
    @Column(name = "sponsor_name", length = 30)         private String sponsorName;
    @Column(name = "sponsor_contact", length = 11)      private String sponsorContact;
    @Column(name = "sponsor_token_hash", length = 64)   private String sponsorTokenHash;
    @Column(nullable = false)                           private boolean active;
    @Column(name = "joined_at", nullable = false)       private Instant joinedAt;

    public static AssemblyTaxiParticipant creator(Long potId, Long verificationId, Instant now) {
        AssemblyTaxiParticipant participant = seated(potId, CREATOR_SEAT, now);
        participant.verificationId = verificationId;
        return participant;
    }

    public static AssemblyTaxiParticipant sponsor(Long potId, String name, String contact, String tokenHash, Instant now) {
        AssemblyTaxiParticipant participant = seated(potId, SPONSOR_SEAT, now);
        participant.sponsorName = name;
        participant.sponsorContact = contact;
        participant.sponsorTokenHash = tokenHash;
        return participant;
    }

    private static AssemblyTaxiParticipant seated(Long potId, short seat, Instant now) {
        AssemblyTaxiParticipant participant = new AssemblyTaxiParticipant();
        participant.potId = potId;
        participant.seat = seat;
        participant.active = true;
        participant.joinedAt = now;
        return participant;
    }
}
