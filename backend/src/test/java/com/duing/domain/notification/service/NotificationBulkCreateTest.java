package com.duing.domain.notification.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.when;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.notice.broadcast.repository.NoticeBroadcastReadRepository;
import com.duing.domain.notice.broadcast.repository.NoticeBroadcastRepository;
import com.duing.domain.notification.controller.dto.response.NotificationResponse;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.notification.service.dto.query.CreateNotificationsResult;
import com.duing.domain.user.repository.UserRepository;
import jakarta.persistence.EntityManagerFactory;
import java.time.Clock;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.stream.IntStream;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.data.domain.PageRequest;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionSynchronization;
import org.springframework.transaction.support.TransactionSynchronizationManager;
import org.springframework.transaction.support.TransactionTemplate;

/** 알림 여러 건을 묶어 저장하는 경로 — 한 건씩 저장할 때와 결과가 같고, 한 건의 실패가 다른 사람의 알림을 막지 않는다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class NotificationBulkCreateTest extends IntegrationTestBase {

    @Autowired private NotificationService notificationService;
    @Autowired private UserRepository userRepository;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private EntityManagerFactory entityManagerFactory;
    @Autowired private PlatformTransactionManager transactionManager;

    private Long saveUserId() {
        return userRepository.save(UserFixture.unique()).getId();
    }

    private CreateNotificationCommand command(Long userId, String title, String dedupKey) {
        return new CreateNotificationCommand(userId, NotificationType.RECRUITMENT_DEADLINE, title, "본문",
                "/clubs/1", Map.of("clubId", 1L), dedupKey);
    }

    private long notificationCount() {
        return jdbcTemplate.queryForObject("SELECT COUNT(*) FROM notification", Long.class);
    }

    @Test
    @DisplayName("묶어 저장한 알림은 한 건씩 저장한 알림과 종류·제목·본문·링크·payload·중복 키·읽음 상태가 모두 같다")
    void bulkRowsEqualSingleRows() {
        Long singleUserId = saveUserId();
        Long bulkUserId = saveUserId();
        List<CreateNotificationCommand> singleCommands = variousCommands(singleUserId);

        singleCommands.forEach(notificationService::createIfAbsent);
        CreateNotificationsResult result = notificationService.createAllIfAbsent(variousCommands(bulkUserId));

        assertThat(result).isEqualTo(new CreateNotificationsResult(singleCommands.size(), 0));
        assertThat(storedRows(bulkUserId)).hasSize(singleCommands.size()).isEqualTo(storedRows(singleUserId));
    }

    private List<CreateNotificationCommand> variousCommands(Long userId) {
        return List.of(
                new CreateNotificationCommand(userId, NotificationType.APPLICATION_PENDING_REMINDER,
                        "따옴표 \"제목\" \\ 🎉", "줄\n바꿈 · 'quote' <b>", null,
                        Map.of("recruitmentId", 9_007_199_254_740_993L, "pendingCount", 3), "same:1"),
                new CreateNotificationCommand(userId, NotificationType.INTERVIEW_REMINDER, "제".repeat(120),
                        "본".repeat(300), "/me/applications/1", Map.of("startTime", "2027-01-02T10:00"), "same:2"),
                new CreateNotificationCommand(userId, NotificationType.FEE_BILL_DUE_SOON, "제목", "본문", "/me/fees",
                        Map.of(), "same:3"),
                new CreateNotificationCommand(userId, NotificationType.FEE_BILL_OVERDUE, "제목", "본문", "/me/fees",
                        null, "same:4"));
    }

    private List<Map<String, Object>> storedRows(Long userId) {
        return jdbcTemplate.queryForList("SELECT type, title, body, link_url, payload::text AS payload_text, dedup_key, read_at"
                + " FROM notification WHERE user_id = ? ORDER BY dedup_key", userId);
    }

    @Test
    @DisplayName("이미 있는 알림과 목록 안에서 겹친 알림은 건너뛰고, 실제로 새로 만든 건수만 센다")
    void skipsExistingAndRepeatedCommands() {
        Long userId = saveUserId();
        notificationService.createIfAbsent(command(userId, "먼저 만든 알림", "existing"));

        CreateNotificationsResult result = notificationService.createAllIfAbsent(List.of(
                command(userId, "나중 알림", "existing"), command(userId, "새 알림", "new"), command(userId, "새 알림", "new")));

        assertThat(result).isEqualTo(new CreateNotificationsResult(1, 0));
        assertThat(jdbcTemplate.queryForList("SELECT title FROM notification ORDER BY id", String.class))
                .containsExactly("먼저 만든 알림", "새 알림");
    }

    @Test
    @DisplayName("묶음 크기를 넘는 목록은 묶음마다 한 문장으로 빠짐없이 저장한다")
    void insertsOneStatementPerBatch() {
        Long userId = saveUserId();
        List<CreateNotificationCommand> commands = IntStream.range(0, 501)
                .mapToObj(index -> command(userId, "제목", "batch:" + index)).toList();
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        statistics.clear();

        CreateNotificationsResult result = notificationService.createAllIfAbsent(commands);
        long statementCount = statistics.getPrepareStatementCount();
        statistics.setStatisticsEnabled(false);

        assertThat(result).isEqualTo(new CreateNotificationsResult(501, 0));
        assertThat(notificationCount()).isEqualTo(501);
        assertThat(statementCount).isEqualTo(2);
    }

    @Test
    @DisplayName("제목이 길이 제한을 넘는 알림이 섞여도 그 건만 실패로 세고 같은 묶음의 나머지는 모두 저장된다")
    void oneRejectedCommandDoesNotBlockOthers() {
        Long rejectedUserId = saveUserId();
        List<CreateNotificationCommand> commands = new ArrayList<>(IntStream.range(0, 10)
                .mapToObj(index -> command(saveUserId(), "제목", "mixed")).toList());
        commands.add(5, command(rejectedUserId, "긴".repeat(121), "mixed"));

        CreateNotificationsResult result = notificationService.createAllIfAbsent(commands);

        assertThat(result).isEqualTo(new CreateNotificationsResult(10, 1));
        assertThat(jdbcTemplate.queryForList("SELECT user_id FROM notification", Long.class))
                .hasSize(10).doesNotContain(rejectedUserId);
    }

    @Test
    @DisplayName("원래 요청의 커밋 직후에 불러도 연결을 하나만 더 쓰고, 저장 실패가 원래 요청으로 새지 않는다")
    void usesOneExtraConnectionAndDoesNotLeakFailureAfterCommit() {
        List<CreateNotificationCommand> commands = IntStream.range(0, 20)
                .mapToObj(index -> command(saveUserId(), "제목", "after-commit")).toList();
        CreateNotificationCommand rejectedCommand = command(saveUserId(), "긴".repeat(121), "rejected");
        CreateNotificationCommand unknownUserCommand = command(null, "제목", "unknown-user");
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        List<Long> connectCounts = new ArrayList<>();
        List<CreateNotificationsResult> results = new ArrayList<>();
        statistics.setStatisticsEnabled(true);

        new TransactionTemplate(transactionManager).executeWithoutResult(status -> {
            saveUserId();
            TransactionSynchronizationManager.registerSynchronization(new TransactionSynchronization() {
                @Override
                public void afterCommit() {
                    long before = statistics.getConnectCount();
                    results.add(notificationService.createAllIfAbsent(commands));
                    connectCounts.add(statistics.getConnectCount() - before);
                    results.add(notificationService.createAllIfAbsent(List.of(rejectedCommand, unknownUserCommand)));
                }
            });
        });
        statistics.setStatisticsEnabled(false);

        assertThat(results).containsExactly(new CreateNotificationsResult(20, 0), new CreateNotificationsResult(0, 2));
        assertThat(connectCounts).containsExactly(1L);
    }

    @Test
    @DisplayName("묶음 저장 중 DB 연결이 끊겨도 한 건씩 다시 저장해 알림을 잃지 않는다")
    void retriesOneByOneAfterConnectionFailure() {
        NotificationRepository droppedOnceRepository = mock(NotificationRepository.class);
        when(droppedOnceRepository.bulkInsertIfAbsent(any()))
                .thenThrow(new DataAccessResourceFailureException("주입된 연결 끊김")).thenReturn(1);
        GeneralNotificationService service = new GeneralNotificationService(droppedOnceRepository,
                mock(NoticeBroadcastRepository.class), mock(NoticeBroadcastReadRepository.class), Clock.systemDefaultZone());

        CreateNotificationsResult result = service.createAllIfAbsent(
                List.of(command(1L, "제목", "a"), command(2L, "제목", "b"), command(3L, "제목", "c")));

        assertThat(result).isEqualTo(new CreateNotificationsResult(3, 0));
    }

    @Test
    @DisplayName("같은 목록을 서로 다른 순서로 동시에 저장해도 한 건씩만 생기고 겹친 건을 실패로 세지 않는다")
    void concurrentSameCommandsCreateEachOnce() throws Exception {
        List<CreateNotificationCommand> commands = new ArrayList<>(IntStream.range(0, 300)
                .mapToObj(index -> command(saveUserId(), "제목", "race")).toList());
        List<CreateNotificationCommand> reversed = commands.reversed();

        List<CreateNotificationsResult> results = new ArrayList<>();
        try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
            List<Callable<CreateNotificationsResult>> runs = List.of(
                    () -> notificationService.createAllIfAbsent(commands),
                    () -> notificationService.createAllIfAbsent(reversed));
            for (Future<CreateNotificationsResult> run : executor.invokeAll(runs)) {
                results.add(run.get());
            }
        }

        assertThat(results).extracting(CreateNotificationsResult::failed).containsOnly(0);
        assertThat(results.stream().mapToInt(CreateNotificationsResult::created).sum()).isEqualTo(300);
        assertThat(notificationCount()).isEqualTo(300);
    }

    @Test
    @DisplayName("한 사람이 같은 묶음에서 여러 알림을 받으면 알림 목록에는 나중에 넣은 것이 위에 온다")
    void keepsCommandOrderInUserList() {
        Long userId = saveUserId();

        notificationService.createAllIfAbsent(List.of(
                command(userId, "첫째", "order:3"), command(userId, "둘째", "order:1"), command(userId, "셋째", "order:2")));

        assertThat(notificationService.listMine(userId, false, PageRequest.of(0, 10)).getContent())
                .extracting(NotificationResponse::title).containsExactly("셋째", "둘째", "첫째");
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(DISTINCT created_at) FROM notification WHERE user_id = ?", Long.class, userId)).isEqualTo(3);
    }
}
