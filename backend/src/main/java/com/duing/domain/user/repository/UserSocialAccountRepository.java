package com.duing.domain.user.repository;

import com.duing.domain.user.entity.SocialProvider;
import com.duing.domain.user.entity.UserSocialAccount;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface UserSocialAccountRepository extends JpaRepository<UserSocialAccount, Long> {

    /** 회원 id 만 읽는다 — 회원 엔티티를 올리지 않아야 뒤의 users 행 잠금 조회가 그 트랜잭션의 첫 조회가 된다. */
    @Query("SELECT account.userId FROM UserSocialAccount account "
            + "WHERE account.provider = :provider AND account.providerUserId = :providerUserId")
    Optional<Long> findUserIdByProviderAndProviderUserId(
            @Param("provider") SocialProvider provider, @Param("providerUserId") String providerUserId);

    boolean existsByUserIdAndProviderAndProviderUserId(Long userId, SocialProvider provider, String providerUserId);

    Optional<UserSocialAccount> findByUserIdAndProvider(Long userId, SocialProvider provider);

    /** 연결을 해제한다(soft delete + 제공자 회원번호 삭제). 해제한 연결이 있었으면 true. */
    default boolean unlink(Long userId, SocialProvider provider) {
        Optional<UserSocialAccount> linkedAccount = findByUserIdAndProvider(userId, provider);
        linkedAccount.ifPresent(this::delete);
        return linkedAccount.isPresent();
    }
}
