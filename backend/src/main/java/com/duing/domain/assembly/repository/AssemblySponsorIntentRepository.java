package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblySponsorIntent;
import java.time.Instant;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface AssemblySponsorIntentRepository extends JpaRepository<AssemblySponsorIntent, Long> {

    long countByCreatedAtAfter(Instant since);

    boolean existsByTokenHashAndCreatedAtAfter(String tokenHash, Instant since);

    @Modifying
    @Query("DELETE FROM AssemblySponsorIntent intent WHERE intent.tokenHash = :tokenHash")
    int withdraw(@Param("tokenHash") String tokenHash);

    @Modifying
    @Query("DELETE FROM AssemblySponsorIntent intent WHERE intent.createdAt < :cutoff")
    int purgeCreatedBefore(@Param("cutoff") Instant cutoff);
}
