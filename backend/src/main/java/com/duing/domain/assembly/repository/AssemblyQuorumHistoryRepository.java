package com.duing.domain.assembly.repository;

import com.duing.domain.assembly.entity.AssemblyQuorumHistory;
import com.duing.domain.assembly.service.dto.query.AssemblyQuorumHistoryQuery;
import java.util.List;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

public interface AssemblyQuorumHistoryRepository extends JpaRepository<AssemblyQuorumHistory, Long> {

    @Query("""
            SELECT new com.duing.domain.assembly.service.dto.query.AssemblyQuorumHistoryQuery(
                history.id, history.quorumCurrent, history.quorumTarget, changer.name, history.changedAt)
              FROM AssemblyQuorumHistory history LEFT JOIN User changer ON changer.id = history.changedBy
             ORDER BY history.id DESC
            """)
    List<AssemblyQuorumHistoryQuery> findRecent(Limit limit);
}
