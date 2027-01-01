package com.duing.domain.notification.repository;

import com.duing.domain.notification.entity.Notification;
import java.time.LocalDateTime;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface NotificationRepository extends JpaRepository<Notification, Long>, NotificationRepositoryCustom {

    boolean existsByUserIdAndDedupKey(Long userId, String dedupKey);

    /** createdAtFrom 은 TimeMapper.systemNow 기준으로 넘긴다 — created_at 이 JVM 벽시계다. */
    boolean existsByUserIdAndDedupKeyStartingWithAndCreatedAtGreaterThanEqual(
            Long userId, String dedupKeyPrefix, LocalDateTime createdAtFrom);

    long countByUserIdAndReadAtIsNull(Long userId);

    Optional<Notification> findByIdAndUserId(Long id, Long userId);
}
