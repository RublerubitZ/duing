package com.duing.domain.promotion.entity;

import com.duing.domain.promotion.exception.PromotionException;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EntityListeners;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.time.Instant;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

/**
 * 총동연이 동아리 홍보글·홈 배너에 한 조치 — insert-only(AdminUserActionLog 전례). 사유는 그 동아리 운영진에게 그대로 보인다.
 * 대상 제목을 스냅샷하는 이유는 지운 뒤에도 무엇이었는지 알 수 있게 하려는 것이다.
 */
@Getter
@Entity
@Table(name = "club_promotion_admin_action")
@EntityListeners(AuditingEntityListener.class)
@NoArgsConstructor(access = AccessLevel.PROTECTED)
public class ClubPromotionAdminAction {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "club_id", nullable = false)
    private Long clubId;

    @Enumerated(EnumType.STRING)
    @Column(name = "target_type", nullable = false, length = 20)
    private ClubPromotionTargetType targetType;

    @Column(name = "target_id", nullable = false)
    private Long targetId;

    @Column(name = "target_title", nullable = false, length = 120)
    private String targetTitle;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ClubPromotionActionType action;

    @Column(length = 200)
    private String reason;

    @Column(name = "actor_user_id", nullable = false)
    private Long actorUserId;

    @CreatedDate
    @Column(name = "created_at", nullable = false, updatable = false)
    private Instant createdAt;

    @Builder(access = AccessLevel.PRIVATE)
    private ClubPromotionAdminAction(Long clubId, ClubPromotionTargetType targetType, Long targetId,
                                     String targetTitle, ClubPromotionActionType action,
                                     String reason, Long actorUserId) {
        this.clubId = clubId;
        this.targetType = targetType;
        this.targetId = targetId;
        this.targetTitle = targetTitle;
        this.action = action;
        this.reason = reason;
        this.actorUserId = actorUserId;
    }

    public static ClubPromotionAdminAction of(Long clubId, ClubPromotionTargetType targetType, Long targetId,
                                              String targetTitle, ClubPromotionActionType action,
                                              String reason, Long actorUserId) {
        String trimmedReason = reason == null || reason.isBlank() ? null : reason.trim();
        if (trimmedReason == null && action != ClubPromotionActionType.RESTORE) {
            throw new PromotionException.ReasonRequiredException();
        }
        return ClubPromotionAdminAction.builder()
                .clubId(clubId)
                .targetType(targetType)
                .targetId(targetId)
                .targetTitle(targetTitle)
                .action(action)
                .reason(trimmedReason)
                .actorUserId(actorUserId)
                .build();
    }
}
