package com.duing.domain.notification;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.notification.service.NotificationService;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.util.Map;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 알림 종류는 저장 enum 이라 상수를 먼저 릴리스하고 쓰는 코드는 다음 릴리스에 낸다 —
 * 다음 릴리스가 쓴 값을 이 이미지(그때의 롤백 기준)가 저장 칸(VARCHAR 40) 안에서 다시 읽어 낼 수 있는지 모든 종류로 본다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class NotificationTypeStorageTest extends IntegrationTestBase {

    @Autowired NotificationService notificationService;
    @Autowired NotificationRepository notificationRepository;
    @Autowired UserRepository userRepository;
    @Autowired JdbcTemplate jdbcTemplate;

    @ParameterizedTest
    @EnumSource(NotificationType.class)
    @DisplayName("알림 종류는 저장 칸에 들어가고 다시 읽으면 같은 종류로 돌아온다")
    void typesRoundTrip(NotificationType type) {
        User recipient = userRepository.save(UserFixture.unique());

        notificationService.createIfAbsent(new CreateNotificationCommand(recipient.getId(), type,
                "알림 제목", "알림 본문", "/me", Map.of(), type.name() + ":r=1"));

        String storedType = jdbcTemplate.queryForObject(
                "SELECT type FROM notification WHERE user_id = ?", String.class, recipient.getId());
        assertThat(storedType).isEqualTo(type.name());
        assertThat(notificationRepository.findAll()).extracting(Notification::getType).containsExactly(type);
    }
}
