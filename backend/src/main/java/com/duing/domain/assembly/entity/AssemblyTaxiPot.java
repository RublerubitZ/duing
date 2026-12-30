package com.duing.domain.assembly.entity;

import com.duing.domain.assembly.exception.AssemblyException;
import com.duing.domain.assembly.service.dto.command.CreateTaxiPotCommand;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import java.time.LocalDateTime;
import lombok.AccessLevel;
import lombok.Getter;
import lombok.NoArgsConstructor;

@Getter
@Entity
@Table(name = "assembly_taxi_pot")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyTaxiPot {

    public static final int MAX_MEMBERS = 2;

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, length = 60)             private String origin;
    @Column(nullable = false, length = 60)             private String destination;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)             private AssemblyRideDirection direction;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)             private AssemblyTransport transport;
    /** 탄 시각(KST 벽시계). */
    @Column(name = "depart_at", nullable = false)      private LocalDateTime departAt;
    /** 재학생이 적은 교통비(원). 이 칸이 생기기 전에 올라온 글은 null. */
    private Integer fare;
    @Column(name = "open_chat_url", nullable = false, length = 200) private String openChatUrl;
    @Column(length = 200)                              private String note;
    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 10)             private AssemblyTaxiPotStatus status;
    @Column(name = "close_reason", length = 100)       private String closeReason;
    @Column(name = "created_at", nullable = false)     private Instant createdAt;

    public static AssemblyTaxiPot create(CreateTaxiPotCommand command, AssemblyVerification creator, Instant now) {
        AssemblyTaxiPot pot = new AssemblyTaxiPot();
        pot.origin = command.origin().trim();
        pot.destination = command.destination().trim();
        pot.direction = creator.getDirection();
        pot.transport = creator.getTransport();
        pot.departAt = command.departAt();
        pot.fare = command.fare();
        pot.openChatUrl = command.openChatUrl().trim();
        pot.note = command.note() == null || command.note().isBlank() ? null : command.note().trim();
        pot.status = AssemblyTaxiPotStatus.OPEN;
        pot.createdAt = now;
        return pot;
    }

    public void match() {
        switch (status) {
            case MATCHED -> throw new AssemblyException.TaxiPotAlreadyMatchedException();
            case CANCELLED, CLOSED -> throw new AssemblyException.TaxiPotClosedException();
            case OPEN -> this.status = AssemblyTaxiPotStatus.MATCHED;
        }
    }

    public void reopen() {
        this.status = AssemblyTaxiPotStatus.OPEN;
    }

    /** 올린 재학생의 취소. 매칭된 글을 취소하고 다시 올려 같은 영수증으로 거듭 후원받지 못하게 매칭 전에만 받는다. */
    public void cancel() {
        if (status == AssemblyTaxiPotStatus.MATCHED) {
            throw new AssemblyException.MatchedTaxiPotCancelException();
        }
        this.status = AssemblyTaxiPotStatus.CANCELLED;
    }

    public void close(String reason) {
        if (status == AssemblyTaxiPotStatus.CANCELLED || status == AssemblyTaxiPotStatus.CLOSED) {
            throw new AssemblyException.TaxiPotClosedException();
        }
        this.status = AssemblyTaxiPotStatus.CLOSED;
        this.closeReason = reason == null || reason.isBlank() ? null : reason.trim();
    }

    public int currentMembers() {
        return status == AssemblyTaxiPotStatus.MATCHED ? MAX_MEMBERS : 1;
    }
}
