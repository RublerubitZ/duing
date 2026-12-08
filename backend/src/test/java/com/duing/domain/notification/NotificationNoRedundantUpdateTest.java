package com.duing.domain.notification;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.notice.broadcast.service.NoticeBroadcaster;
import com.duing.domain.notice.entity.Notice;
import com.duing.domain.notice.entity.NoticeCategory;
import com.duing.domain.notice.entity.NoticeContentFormat;
import com.duing.domain.notice.entity.NoticeVisibility;
import com.duing.domain.notice.repository.NoticeRepository;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.notification.service.NotificationService;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.user.repository.UserRepository;
import jakarta.persistence.EntityManagerFactory;
import java.lang.reflect.Field;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicLong;
import org.hibernate.SessionFactory;
import org.hibernate.stat.EntityStatistics;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 개인 알림을 저장한 트랜잭션이 커밋될 때 바뀐 값 없이 같은 행 UPDATE 가 다시 나가지 않는지 본다(#1768).
 * 각 경로가 자기 트랜잭션에서 커밋되도록 테스트는 트랜잭션 없이 돈다 — 커밋 때의 변경 감지까지 계측에 들어간다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class NotificationNoRedundantUpdateTest extends IntegrationTestBase {

    @Autowired private NoticeBroadcaster broadcaster;
    @Autowired private NotificationService notificationService;
    @Autowired private NoticeRepository noticeRepository;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private ClubRepository clubRepository;
    @Autowired private ClubMemberRepository clubMemberRepository;
    @Autowired private EntityManagerFactory entityManagerFactory;
    @Autowired private JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());
    private Statistics statistics;
    private boolean statisticsWereEnabled;

    @BeforeEach
    void enableStatistics() {
        // SessionFactory 전역 통계라 REQUIRES_NEW 트랜잭션의 문장도 잡힌다. 공유 컨텍스트 상태이므로 끝나면 되돌린다.
        statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statisticsWereEnabled = statistics.isStatisticsEnabled();
        statistics.setStatisticsEnabled(true);
    }

    @AfterEach
    void restoreStatistics() {
        statistics.setStatisticsEnabled(statisticsWereEnabled);
    }

    @Test
    @DisplayName("임원 전체 공지 팬아웃은 수신자마다 INSERT 만 하고 같은 행 UPDATE 는 내지 않는다")
    void officersAllFanOutDoesNotUpdateInsertedNotifications() {
        Long authorId = userRepository.save(UserFixture.admin()).getId();
        Club club = saveActiveClub();
        clubMemberRepository.save(ClubMember.of(club, userRepository.save(UserFixture.unique()), ClubMemberRole.LEADER));
        clubMemberRepository.save(ClubMember.of(club, userRepository.save(UserFixture.unique()), ClubMemberRole.OFFICER));
        clubMemberRepository.save(ClubMember.of(club, userRepository.save(UserFixture.unique()), ClubMemberRole.OFFICER));
        Notice notice = persistNotice(authorId);
        statistics.clear();

        broadcaster.publish(notice, List.of());

        EntityStatistics notificationStatistics = notificationStatistics();
        assertThat(notificationStatistics.getInsertCount()).isEqualTo(3);
        assertThat(notificationStatistics.getUpdateCount()).isZero();
    }

    @Test
    @DisplayName("개별 알림 생성은 payload 에 Long 값이 있어도 저장 뒤 같은 행 UPDATE 를 내지 않는다")
    void createIfAbsentWithLongPayloadDoesNotUpdateInsertedNotification() {
        Long userId = userRepository.save(UserFixture.unique()).getId();
        statistics.clear();

        boolean created = notificationService.createIfAbsent(commandWithLongPayload(userId));

        EntityStatistics notificationStatistics = notificationStatistics();
        assertThat(created).isTrue();
        assertThat(notificationStatistics.getInsertCount()).isEqualTo(1);
        assertThat(notificationStatistics.getUpdateCount()).isZero();
    }

    @Test
    @DisplayName("읽음 처리는 여전히 UPDATE 한 건으로 read_at 을 저장하고, payload 는 저장한 값 그대로다")
    void markReadStillUpdatesReadAt() {
        Long userId = userRepository.save(UserFixture.unique()).getId();
        notificationService.createIfAbsent(commandWithLongPayload(userId));
        Notification saved = notificationRepository.findAll().get(0);
        statistics.clear();

        notificationService.markRead(userId, saved.getId());

        assertThat(notificationStatistics().getUpdateCount()).isEqualTo(1);
        assertThat(jdbcTemplate.queryForObject(
                "SELECT read_at IS NOT NULL FROM notification WHERE id = ?", Boolean.class, saved.getId())).isTrue();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT payload ->> 'applicationId' FROM notification WHERE id = ?", String.class, saved.getId()))
                .isEqualTo("42");
    }

    private EntityStatistics notificationStatistics() {
        return statistics.getEntityStatistics(Notification.class.getName());
    }

    private CreateNotificationCommand commandWithLongPayload(Long userId) {
        // 문자열만 담으면 JSON 왕복 뒤에도 값이 같아 수정 전에도 UPDATE 가 없다 — Long 이 들어가야 회귀를 잡는다.
        return new CreateNotificationCommand(
                userId, NotificationType.APPLICATION_RECEIVED, "새 지원서", "지원서가 도착했어요", "/manage/applications",
                Map.of("applicationId", 42L), "application-received:" + sequence.incrementAndGet());
    }

    private Club saveActiveClub() {
        long seq = sequence.incrementAndGet();
        Club club = Club.create("동아리" + seq, ClubCategory.ACADEMIC, "분과", "설명", null);
        try {
            Field statusField = Club.class.getDeclaredField("status");
            statusField.setAccessible(true);
            statusField.set(club, ClubStatus.ACTIVE);
        } catch (ReflectiveOperationException reflectionFailure) {
            throw new IllegalStateException(reflectionFailure);
        }
        return clubRepository.save(club);
    }

    private Notice persistNotice(Long authorId) {
        return noticeRepository.save(Notice.create(
                "공지", "요약", "본문", "https://example.com/cover.png", null,
                NoticeCategory.GENERAL, List.of(),
                NoticeVisibility.OFFICERS_ALL, null, false, null, true,
                null, null, null, null, null, NoticeContentFormat.MARKDOWN, authorId));
    }
}
