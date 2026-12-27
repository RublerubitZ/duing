package com.duing.domain.promotion.repository;

import com.duing.domain.promotion.entity.ClubPromotionActionType;
import com.duing.domain.promotion.entity.ClubPromotionAdminAction;
import com.duing.domain.promotion.entity.ClubPromotionTargetType;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface ClubPromotionAdminActionRepository extends JpaRepository<ClubPromotionAdminAction, Long> {

    Optional<ClubPromotionAdminAction> findFirstByTargetTypeAndTargetIdAndActionOrderByIdDesc(
            ClubPromotionTargetType targetType, Long targetId, ClubPromotionActionType action);

    /** 대상마다 가장 최근 조치 한 건씩 — 목록 화면이 줄마다 조회하지 않게 한다. */
    @Query("""
        SELECT adminAction FROM ClubPromotionAdminAction adminAction
        WHERE adminAction.id IN (
            SELECT MAX(latest.id) FROM ClubPromotionAdminAction latest
            WHERE latest.targetType = :targetType
              AND latest.action = :action
              AND latest.targetId IN :targetIds
            GROUP BY latest.targetId)
    """)
    List<ClubPromotionAdminAction> findLatestPerTarget(@Param("targetType") ClubPromotionTargetType targetType,
                                                       @Param("action") ClubPromotionActionType action,
                                                       @Param("targetIds") Collection<Long> targetIds);
}
