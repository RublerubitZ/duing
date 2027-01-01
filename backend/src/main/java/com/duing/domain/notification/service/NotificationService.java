package com.duing.domain.notification.service;

import com.duing.domain.notification.controller.dto.response.NotificationResponse;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.notification.service.dto.query.CreateNotificationsResult;
import java.util.List;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;

public interface NotificationService {

    /**
     * dedup_key 충돌 시 조용히 무시. 새로 생성됐을 때만 true.
     */
    boolean createIfAbsent(CreateNotificationCommand command);

    /**
     * 여러 건을 묶어 저장한다 — 중복 규칙은 {@link #createIfAbsent} 와 같다. 저장에 실패한 건은 그 건만 빠지고 failed 로 센다(예외를 던지지 않는다).
     * AFTER_COMMIT 리스너에서 부를 때 리스너 메서드에 {@code @Transactional} 을 붙이지 않는다 — 연결을 하나 더 쥔다.
     */
    CreateNotificationsResult createAllIfAbsent(List<CreateNotificationCommand> commands);

    Page<NotificationResponse> listMine(Long userId, boolean unreadOnly, Pageable pageable);

    long unreadCount(Long userId);

    void markRead(Long userId, Long notificationId);

    void markAllRead(Long userId);

    void markBroadcastRead(Long userId, Long broadcastId);
}
