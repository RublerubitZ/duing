package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblyTaxiPot;
import com.duing.domain.assembly.entity.AssemblyTaxiPotStatus;
import jakarta.persistence.LockModeType;
import java.time.Instant;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AssemblyTaxiPotRepository extends JpaRepository<AssemblyTaxiPot, Long> {

    // 참여·나가기·취소·강제 종료는 모두 이 행을 먼저 잠가 한 줄로 선다.
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT pot FROM AssemblyTaxiPot pot WHERE pot.id = :potId")
    Optional<AssemblyTaxiPot> findByIdForUpdate(@Param("potId") Long potId);

    List<AssemblyTaxiPot> findByStatusInAndDepartAtAfter(Collection<AssemblyTaxiPotStatus> statuses, LocalDateTime now,
                                                         Pageable pageable);

    Page<AssemblyTaxiPot> findByStatus(AssemblyTaxiPotStatus status, Pageable pageable);

    // 인증이 먼저 7일을 채우면 올린 사람 없는 글이 남아 후원까지 받을 수 있다 — 그 글도 함께 지운다.
    @Modifying
    @Query("""
            DELETE FROM AssemblyTaxiPot pot
             WHERE pot.createdAt < :cutoff
                OR pot.id IN (SELECT participant.potId FROM AssemblyTaxiParticipant participant
                                JOIN AssemblyVerification verification ON verification.id = participant.verificationId
                               WHERE verification.createdAt < :cutoff)
            """)
    int purgeCreatedBefore(@Param("cutoff") Instant cutoff);
}
