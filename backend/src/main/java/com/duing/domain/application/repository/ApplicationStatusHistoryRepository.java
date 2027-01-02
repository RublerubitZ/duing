package com.duing.domain.application.repository;

import com.duing.domain.application.entity.ApplicationStatusHistory;
import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ApplicationStatusHistoryRepository
        extends JpaRepository<ApplicationStatusHistory, Long> {

    /** newest-first. changedBy fetch join 으로 N+1 방지. */
    @Query("SELECT h FROM ApplicationStatusHistory h "
            + "JOIN FETCH h.changedBy "
            + "WHERE h.application.id = :applicationId "
            + "ORDER BY h.createdAt DESC")
    List<ApplicationStatusHistory> findByApplicationIdOrderByCreatedAtDesc(
            @Param("applicationId") Long applicationId);

    /**
     * 일괄 전이의 이력을 한 문장으로 남긴다 — 번호를 DB 가 매기는 엔티티 저장은 건마다 INSERT 가 나간다. 두 배열은 같은 자리끼리 한 건이다.
     * 시각은 DB 기본값(NOW() = 트랜잭션 시작)이 아니라 쓰는 순간이다 — 잠금을 기다리는 동안 저장된 다른 변경이 최신순 이력에서 위로 오지 않게 한다.
     * 한 번만 읽어(WITH) 모든 행과 두 칼럼이 같은 값이 된다. 칼럼에 시간대가 없어 세션 시간대로 바뀌는 것은 기본값과 같다.
     */
    @Modifying
    @Query(value = """
            WITH written AS (SELECT clock_timestamp() AS written_at)
            INSERT INTO application_status_history
                   (application_id, previous_status, new_status, changed_by, created_at, updated_at)
            SELECT changed.application_id, changed.previous_status, :newStatus, :changedBy, written.written_at, written.written_at
            FROM written, unnest(CAST(:applicationIds AS bigint[]), CAST(:previousStatuses AS varchar[]))
                     AS changed(application_id, previous_status)
            """, nativeQuery = true)
    void insertAll(@Param("applicationIds") Long[] applicationIds, @Param("previousStatuses") String[] previousStatuses,
                   @Param("newStatus") String newStatus, @Param("changedBy") Long changedBy);
}
