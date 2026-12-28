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
@Table(name = "assembly_quorum_history")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class AssemblyQuorumHistory {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;
    @Column(name = "quorum_current", nullable = false) private int quorumCurrent;
    @Column(name = "quorum_target")                    private Integer quorumTarget;
    @Column(name = "changed_by", nullable = false)     private Long changedBy;
    @Column(name = "changed_at", nullable = false)     private Instant changedAt;

    public static AssemblyQuorumHistory create(int quorumCurrent, Integer quorumTarget, Long changedBy, Instant changedAt) {
        AssemblyQuorumHistory history = new AssemblyQuorumHistory();
        history.quorumCurrent = quorumCurrent;
        history.quorumTarget = quorumTarget;
        history.changedBy = changedBy;
        history.changedAt = changedAt;
        return history;
    }
}
