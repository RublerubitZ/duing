package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblyRideDirection;
import com.duing.domain.assembly.entity.AssemblyVerification;
import com.duing.domain.assembly.entity.AssemblyVerificationStatus;
import jakarta.persistence.LockModeType;
import java.time.Instant;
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

public interface AssemblyVerificationRepository extends JpaRepository<AssemblyVerification, Long> {

    Optional<AssemblyVerification> findByTokenHash(String tokenHash);

    List<AssemblyVerification> findByTokenHashInOrderById(Collection<String> tokenHashes);

    // 거절된 신청은 뺀다 — 옛 복구 코드가 같은 방향의 살아 있는 인증 쿠키를 덮어쓰지 않게 한다.
    // 엔티티가 아니라 id 만 읽는다 — 먼저 읽어 두면 뒤이은 잠금 조회가 승인 전의 옛 엔티티를 돌려준다.
    @Query("SELECT verification.id FROM AssemblyVerification verification "
            + "WHERE verification.studentId = :studentId AND verification.recoveryHash = :recoveryHash "
            + "AND verification.status <> com.duing.domain.assembly.entity.AssemblyVerificationStatus.REJECTED")
    Optional<Long> findIdForRecovery(@Param("studentId") String studentId, @Param("recoveryHash") String recoveryHash);

    Optional<AssemblyVerification> findByStudentIdAndDirectionAndStatus(
            String studentId, AssemblyRideDirection direction, AssemblyVerificationStatus status);

    long countByStatus(AssemblyVerificationStatus status);

    Page<AssemblyVerification> findByStatus(AssemblyVerificationStatus status, Pageable pageable);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT verification FROM AssemblyVerification verification WHERE verification.id = :verificationId")
    Optional<AssemblyVerification> findByIdForUpdate(@Param("verificationId") Long verificationId);

    // Hibernate 의 PESSIMISTIC_WRITE 는 FOR NO KEY UPDATE 라 참여 행의 FK 검사(FOR KEY SHARE)와 겹친다 — 삭제 전에는 FOR UPDATE 로
    // 잠가야 동시에 들어온 참여가 끝난 뒤 '참여 중' 여부를 볼 수 있다.
    @Query(value = "SELECT id FROM assembly_verification WHERE id = :verificationId FOR UPDATE", nativeQuery = true)
    Optional<Long> lockForDelete(@Param("verificationId") Long verificationId);

    // 자식 행(사진·참여)은 FK ON DELETE CASCADE 가 지운다. 개인정보 파기라 soft delete 하지 않는다.
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("DELETE FROM AssemblyVerification verification WHERE verification.id = :verificationId")
    void purgeById(@Param("verificationId") Long verificationId);

    @Modifying
    @Query("DELETE FROM AssemblyVerification verification WHERE verification.createdAt < :cutoff")
    int purgeCreatedBefore(@Param("cutoff") Instant cutoff);
}
