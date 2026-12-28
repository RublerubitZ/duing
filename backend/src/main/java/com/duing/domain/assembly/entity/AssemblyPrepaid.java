package com.duing.domain.assembly.entity;

import com.duing.domain.assembly.service.dto.command.SaveAssemblyPrepaidCommand;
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

/** 선결제 — 매장에 미리 결제해 둔 물품과 남은 수량. */
@Getter
@Entity
@Table(name = "assembly_prepaid")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyPrepaid {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(nullable = false, length = 80)                 private String store;
    @Column(nullable = false, length = 120)                private String item;
    @Column(name = "total_quantity", nullable = false)     private int totalQuantity;
    @Column(name = "remaining_quantity", nullable = false) private int remainingQuantity;
    @Column(name = "usage_guide", length = 500)            private String usageGuide;
    @Column(nullable = false)                              private boolean visible;
    @Column(name = "updated_at", nullable = false)         private Instant updatedAt;

    public static AssemblyPrepaid create(SaveAssemblyPrepaidCommand command, Instant now) {
        AssemblyPrepaid prepaid = new AssemblyPrepaid();
        prepaid.update(command, now);
        return prepaid;
    }

    public void update(SaveAssemblyPrepaidCommand command, Instant now) {
        this.store = command.store().trim();
        this.item = command.item().trim();
        this.totalQuantity = command.totalQuantity();
        this.remainingQuantity = command.remainingQuantity();
        this.usageGuide = command.usageGuide() == null || command.usageGuide().isBlank() ? null : command.usageGuide().trim();
        this.visible = command.visible();
        this.updatedAt = now;
    }
}
