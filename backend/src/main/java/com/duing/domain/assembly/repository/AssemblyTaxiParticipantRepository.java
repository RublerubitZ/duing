package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblyTaxiParticipant;
import com.duing.domain.assembly.service.dto.query.AdminTaxiPotMemberQuery;
import java.time.LocalDateTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AssemblyTaxiParticipantRepository extends JpaRepository<AssemblyTaxiParticipant, Long> {

    Optional<AssemblyTaxiParticipant> findByVerificationIdAndActiveTrue(Long verificationId);

    Optional<AssemblyTaxiParticipant> findByPotIdAndVerificationIdAndActiveTrue(Long potId, Long verificationId);

    Optional<AssemblyTaxiParticipant> findBySponsorTokenHashAndActiveTrue(String sponsorTokenHash);

    @Query("SELECT participant.sponsorName FROM AssemblyTaxiParticipant participant "
            + "WHERE participant.potId = :potId AND participant.active = true AND participant.sponsorName IS NOT NULL")
    Optional<String> findActiveSponsorName(@Param("potId") Long potId);

    @Modifying(flushAutomatically = true)
    @Query("""
            UPDATE AssemblyTaxiParticipant participant SET participant.active = false
             WHERE participant.sponsorContact = :contact AND participant.active = true
               AND participant.potId IN (SELECT pot.id FROM AssemblyTaxiPot pot WHERE pot.departAt <= :now)
            """)
    void releaseDepartedSponsor(@Param("contact") String contact, @Param("now") LocalDateTime now);

    // 출발이 지난 택시팟의 자리를 비워 다음 택시팟을 탈 수 있게 한다 — 별도 만료 잡 없이 만들기·참여 때 정리한다.
    @Modifying(flushAutomatically = true)
    @Query("""
            UPDATE AssemblyTaxiParticipant participant SET participant.active = false
             WHERE participant.verificationId = :verificationId AND participant.active = true
               AND participant.potId IN (SELECT pot.id FROM AssemblyTaxiPot pot WHERE pot.departAt <= :now)
            """)
    void releaseDeparted(@Param("verificationId") Long verificationId, @Param("now") LocalDateTime now);

    @Modifying(flushAutomatically = true)
    @Query("UPDATE AssemblyTaxiParticipant participant SET participant.active = false WHERE participant.potId = :potId")
    void deactivateAll(@Param("potId") Long potId);

    @Modifying(flushAutomatically = true)
    @Query("UPDATE AssemblyTaxiParticipant participant SET participant.active = false WHERE participant.id = :participantId")
    void deactivate(@Param("participantId") Long participantId);

    @Query("""
            SELECT new com.duing.domain.assembly.service.dto.query.AdminTaxiPotMemberQuery(
                participant.potId, participant.seat, COALESCE(verification.name, participant.sponsorName),
                verification.studentId, participant.sponsorContact, participant.active, participant.joinedAt)
              FROM AssemblyTaxiParticipant participant
              LEFT JOIN AssemblyVerification verification ON verification.id = participant.verificationId
             WHERE participant.potId IN :potIds
             ORDER BY participant.id
            """)
    List<AdminTaxiPotMemberQuery> findMembers(@Param("potIds") Collection<Long> potIds);
}
