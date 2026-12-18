package com.duing.domain.user.entity;

import com.duing.global.entity.BaseEntity;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.Table;
import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.NoArgsConstructor;
import org.hibernate.annotations.SQLDelete;
import org.hibernate.annotations.SQLRestriction;

/**
 * 회원 계정에 덧붙인 소셜 로그인 연결. 연결일은 createdAt 이다.
 * 해제(delete)는 soft delete 이고 그때 제공자 회원번호를 지운다 — 다시 연결하면 새 행이 생긴다.
 */
@Getter
@Entity
@Table(name = "user_social_account")
@NoArgsConstructor(access = AccessLevel.PROTECTED)
@SQLDelete(sql = "UPDATE user_social_account SET deleted_at = NOW(), provider_user_id = NULL WHERE id = ?")
@SQLRestriction("deleted_at IS NULL")
public class UserSocialAccount extends BaseEntity {

    @Column(name = "user_id", nullable = false)
    private Long userId;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private SocialProvider provider;

    @Column(name = "provider_user_id", length = 64)
    private String providerUserId;

    @Builder
    private UserSocialAccount(Long userId, SocialProvider provider, String providerUserId) {
        this.userId = userId;
        this.provider = provider;
        this.providerUserId = providerUserId;
    }

    public static UserSocialAccount link(Long userId, SocialProvider provider, String providerUserId) {
        return UserSocialAccount.builder()
                .userId(userId)
                .provider(provider)
                .providerUserId(providerUserId)
                .build();
    }
}
