package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblyInfo;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AssemblyInfoRepository extends JpaRepository<AssemblyInfo, Long> {

    @Modifying
    @Query(value = "INSERT INTO assembly_info (id) VALUES (1) ON CONFLICT (id) DO NOTHING", nativeQuery = true)
    void insertIfAbsent();

    /** 화면이 보던 값과 지금 값이 같을 때만 바꾼다 — 0 이면 다른 관리자가 먼저 바꾼 것이다. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query(value = """
            UPDATE assembly_info
               SET quorum_current = :current, quorum_target = CAST(:target AS INTEGER), quorum_updated_at = CURRENT_TIMESTAMP
             WHERE id = 1 AND quorum_current = :expectedCurrent
               AND quorum_target IS NOT DISTINCT FROM CAST(:expectedTarget AS INTEGER)
            """, nativeQuery = true)
    int updateQuorumIfUnchanged(@Param("current") int current, @Param("target") Integer target,
                                @Param("expectedCurrent") int expectedCurrent,
                                @Param("expectedTarget") Integer expectedTarget);
}
