package com.duing.domain.notification.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.federation.entity.FederationInquiry;
import com.duing.domain.federation.repository.FederationInquiryRepository;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.service.dto.command.CreateNotificationCommand;
import com.duing.domain.user.repository.UserRepository;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.support.TransactionTemplate;

/** 원래 작업과 한 트랜잭션에서 저장하는 알림 — 함께 커밋되고 함께 되돌려지며, 알림만 실패하면 작업은 그대로 커밋된다. */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@ExtendWith(OutputCaptureExtension.class)
class InTransactionNotificationWriterTest extends IntegrationTestBase {

    @Autowired private InTransactionNotificationWriter notificationWriter;
    @Autowired private NotificationService notificationService;
    @Autowired private UserRepository userRepository;
    @Autowired private FederationInquiryRepository inquiryRepository;
    @Autowired private JdbcTemplate jdbcTemplate;
    @Autowired private PlatformTransactionManager transactionManager;
    @Autowired private TransactionTemplate transactionTemplate;

    private Long saveUserId() {
        return userRepository.save(UserFixture.unique()).getId();
    }

    private static CreateNotificationCommand command(Long userId, String title, String dedupKey) {
        return new CreateNotificationCommand(userId, NotificationType.INTERVIEW_CANCELLED, title, "본문",
                "/me/applications/1", Map.of("applicationId", 1L), dedupKey);
    }

    private void saveInTransaction(List<CreateNotificationCommand> commands) {
        transactionTemplate.executeWithoutResult(status -> notificationWriter.saveAllIfAbsent(commands));
    }

    private List<Map<String, Object>> storedRows(Long userId) {
        return jdbcTemplate.queryForList("SELECT type, title, body, link_url, payload::text AS payload_text, dedup_key, read_at"
                + " FROM notification WHERE user_id = ? ORDER BY dedup_key", userId);
    }

    private List<String> storedTitles() {
        return jdbcTemplate.queryForList("SELECT title FROM notification ORDER BY id", String.class);
    }

    private FederationInquiry saveInquiry() {
        return inquiryRepository.save(FederationInquiry.create(saveUserId(), "처음 제목", "내용"));
    }

    @Test
    @DisplayName("저장한 알림은 한 건씩 저장한 알림과 종류·제목·본문·링크·payload·중복 키·읽음 상태가 모두 같다")
    void rowsEqualSingleRows() {
        Long singleUserId = saveUserId();
        Long bulkUserId = saveUserId();

        variousCommands(singleUserId).forEach(notificationService::createIfAbsent);
        saveInTransaction(variousCommands(bulkUserId));

        assertThat(storedRows(bulkUserId)).hasSize(4).isEqualTo(storedRows(singleUserId));
    }

    private static List<CreateNotificationCommand> variousCommands(Long userId) {
        return List.of(
                new CreateNotificationCommand(userId, NotificationType.INTERVIEW_SCHEDULED, "따옴표 \"제목\" \\ ? 🎉",
                        "줄\n바꿈 · 'quote' <b>", null,
                        Map.of("applicationId", 9_007_199_254_740_993L, "slotId", 3), "same:1"),
                new CreateNotificationCommand(userId, NotificationType.INTERVIEW_UPDATED, "제".repeat(120),
                        "본".repeat(300), "/me/applications/1", Map.of("startTime", "2027-01-02T10:00"), "same:2"),
                new CreateNotificationCommand(userId, NotificationType.INTERVIEW_CANCELLED, "제목", "본문", "/me",
                        Map.of(), "same:3"),
                new CreateNotificationCommand(userId, NotificationType.INTERVIEW_CANCELLED, "제목", "본문", "/me",
                        null, "same:4"));
    }

    @Test
    @DisplayName("이미 있는 알림과 목록 안에서 겹친 알림은 건너뛰고, 빈 목록은 아무 일도 하지 않는다")
    void skipsExistingAndRepeatedCommands() {
        Long userId = saveUserId();
        saveInTransaction(List.of(command(userId, "먼저 만든 알림", "existing")));

        saveInTransaction(List.of(command(userId, "나중 알림", "existing"),
                command(userId, "새 알림", "new"), command(userId, "새 알림", "new")));
        saveInTransaction(List.of());

        assertThat(storedTitles()).containsExactly("먼저 만든 알림", "새 알림");
    }

    @Test
    @DisplayName("한 건이 거부돼도 나머지 알림은 저장되고, 앞뒤로 한 원래 작업의 변경도 버전까지 정상으로 커밋된다")
    void rejectedNotificationDoesNotRollBackTheWork() {
        FederationInquiry inquiry = saveInquiry();
        Long versionBefore = versionOf(inquiry);
        List<CreateNotificationCommand> commands = new ArrayList<>(IntStream.range(0, 3)
                .mapToObj(index -> command(saveUserId(), "받을 알림 " + index, "key")).toList());
        commands.add(1, command(saveUserId(), "제".repeat(121), "key"));

        transactionTemplate.executeWithoutResult(status -> {
            FederationInquiry managed = inquiryRepository.findById(inquiry.getId()).orElseThrow();
            managed.updateContent("알림 전에 쓴 제목", "내용");
            inquiryRepository.flush();
            managed.updateContent("알림 전에 바꾸고 아직 안 쓴 제목", "내용");
            notificationWriter.saveAllIfAbsent(commands);
            managed.updateContent(managed.getTitle(), "알림 뒤에 바꾼 내용");
        });

        assertThat(storedTitles()).containsExactlyInAnyOrder("받을 알림 0", "받을 알림 1", "받을 알림 2");
        FederationInquiry saved = inquiryRepository.findById(inquiry.getId()).orElseThrow();
        assertThat(saved.getTitle()).isEqualTo("알림 전에 바꾸고 아직 안 쓴 제목");
        assertThat(saved.getContent()).isEqualTo("알림 뒤에 바꾼 내용");
        assertThat(versionOf(inquiry)).isEqualTo(versionBefore + 2);
    }

    @Test
    @DisplayName("알림이 모두 거부된 뒤에도 원래 작업의 버전 충돌은 삼켜지지 않고 그대로 실패한다")
    void versionConflictStillFailsAfterRejectedNotifications() {
        FederationInquiry inquiry = saveInquiry();
        CreateNotificationCommand rejected = command(saveUserId(), "제".repeat(121), "key");
        TransactionTemplate otherTransaction = new TransactionTemplate(transactionManager);
        otherTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);

        assertThatThrownBy(() -> transactionTemplate.executeWithoutResult(status -> {
            FederationInquiry managed = inquiryRepository.findById(inquiry.getId()).orElseThrow();
            otherTransaction.executeWithoutResult(other ->
                    inquiryRepository.findById(inquiry.getId()).orElseThrow().updateContent("먼저 커밋한 제목", "내용"));
            managed.updateContent("늦은 제목", "내용");
            notificationWriter.saveAllIfAbsent(List.of(rejected));
        })).isInstanceOf(OptimisticLockingFailureException.class);

        assertThat(inquiryRepository.findById(inquiry.getId()).orElseThrow().getTitle()).isEqualTo("먼저 커밋한 제목");
    }

    @Test
    @DisplayName("같은 알림을 거꾸로 담은 두 작업이 동시에 저장해도 교착 없이 모두 커밋되고 알림은 한 벌만 남는다")
    void concurrentSameNotificationsInReverseOrderDoNotDeadlock(CapturedOutput output) throws Exception {
        List<CreateNotificationCommand> commands = IntStream.range(0, 300)
                .mapToObj(index -> command(saveUserId(), "알림", "key")).toList();
        try (ExecutorService executor = Executors.newFixedThreadPool(2)) {
            for (int round = 0; round < 10; round++) {
                jdbcTemplate.update("DELETE FROM notification");
                CyclicBarrier startLine = new CyclicBarrier(2);
                List<Future<?>> works = Stream.of(commands, commands.reversed())
                        .<Future<?>>map(ordered -> executor.submit(() -> {
                            startLine.await(10, TimeUnit.SECONDS);
                            saveInTransaction(ordered);
                            return null;
                        })).toList();
                for (Future<?> work : works) {
                    work.get(30, TimeUnit.SECONDS);
                }

                assertThat(storedTitles()).hasSize(300);
            }
        }
        // 교착으로 끊긴 쪽도 나눠서 다시 저장해 결과는 같아진다 — 다시 저장했다는 경고로 가려낸다.
        assertThat(output).doesNotContain("알림 묶음 저장 실패");
    }

    @Test
    @DisplayName("다른 작업과 교착이 나서 알림 저장이 끊겨도 원래 작업은 커밋되고 알림은 다시 저장된다")
    void workSurvivesDeadlockOnNotifications(CapturedOutput output) throws Exception {
        FederationInquiry inquiry = saveInquiry();
        CreateNotificationCommand first = command(saveUserId(), "알림", "key");
        CreateNotificationCommand second = command(saveUserId(), "알림", "key");
        CountDownLatch otherHoldsSecond = new CountDownLatch(1);
        try (ExecutorService executor = Executors.newSingleThreadExecutor()) {
            Future<?> otherWork = executor.submit(() -> transactionTemplate.executeWithoutResult(status -> {
                notificationWriter.saveAllIfAbsent(List.of(second));
                otherHoldsSecond.countDown();
                // 원래 작업이 second 를 기다리기 시작한 뒤 first 를 요청해 고리를 만든다 — 먼저 기다린 원래 작업의 저장이 끊긴다.
                waitUntilSomeoneWaitsForLock();
                notificationWriter.saveAllIfAbsent(List.of(first));
            }));
            otherHoldsSecond.await(10, TimeUnit.SECONDS);

            transactionTemplate.executeWithoutResult(status -> {
                inquiryRepository.findById(inquiry.getId()).orElseThrow().updateContent("교착을 겪은 작업", "내용");
                notificationWriter.saveAllIfAbsent(List.of(first, second));
            });
            otherWork.get(30, TimeUnit.SECONDS);
        }

        assertThat(output).contains("deadlock detected");
        assertThat(inquiryRepository.findById(inquiry.getId()).orElseThrow().getTitle()).isEqualTo("교착을 겪은 작업");
        assertThat(storedTitles()).hasSize(2);
    }

    private void waitUntilSomeoneWaitsForLock() {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (jdbcTemplate.queryForObject("SELECT COUNT(*) FROM pg_locks WHERE NOT granted AND locktype = 'transactionid'", Long.class) == 0) {
            assertThat(System.nanoTime()).as("원래 작업이 잠금을 기다리지 않는다").isLessThan(deadline);
        }
    }

    @Test
    @DisplayName("300건 중 한 건이 거부되면 몇 번 만에 나눠 나머지를 모두 저장한다")
    void splitsInsteadOfSavingOneByOne() {
        List<CreateNotificationCommand> commands = new ArrayList<>(IntStream.range(0, 299)
                .mapToObj(index -> command(saveUserId(), "알림", "key")).toList());
        commands.add(150, command(saveUserId(), "제".repeat(121), "key"));

        saveInTransaction(commands);

        assertThat(storedTitles()).hasSize(299);
        // 한 문장이 넣은 행은 (xmin, cmin) 이 같다 — 절반씩 나누면 저장된 문장이 많아야 9개다(2^9 > 300).
        assertThat(jdbcTemplate.queryForObject(
                "SELECT COUNT(DISTINCT (xmin::text, cmin::text)) FROM notification", Long.class)).isLessThanOrEqualTo(9);
    }

    @Test
    @DisplayName("전원이 거부되면 사람 수만큼 시도하지 않고 상한에서 그만두며 원래 작업은 커밋된다")
    void stopsRetryingWhenEverythingIsRejected(CapturedOutput output) {
        FederationInquiry inquiry = saveInquiry();
        List<CreateNotificationCommand> commands = IntStream.range(0, 300)
                .mapToObj(index -> command(saveUserId(), "제".repeat(121), "key")).toList();

        transactionTemplate.executeWithoutResult(status -> {
            inquiryRepository.findById(inquiry.getId()).orElseThrow().updateContent("알림과 무관한 작업", "내용");
            notificationWriter.saveAllIfAbsent(commands);
        });

        assertThat(output).contains("알림 저장 중단 — 거부가 100번 쌓임");
        assertThat(storedTitles()).isEmpty();
        assertThat(inquiryRepository.findById(inquiry.getId()).orElseThrow().getTitle()).isEqualTo("알림과 무관한 작업");
    }

    @Test
    @DisplayName("세이브포인트도 못 만들 만큼 트랜잭션이 망가졌으면 조용히 되돌려진 채 성공하지 않고 예외로 끝난다")
    void brokenTransactionDoesNotEndAsSuccess() {
        FederationInquiry inquiry = saveInquiry();
        CreateNotificationCommand command = command(saveUserId(), "알림", "key");

        assertThatThrownBy(() -> transactionTemplate.executeWithoutResult(status -> {
            inquiryRepository.findById(inquiry.getId()).orElseThrow().updateContent("사라질 제목", "내용");
            inquiryRepository.flush();
            assertThatThrownBy(() -> jdbcTemplate.execute("SELECT 1/0")).isInstanceOf(DataAccessException.class);
            notificationWriter.saveAllIfAbsent(List.of(command));
        })).hasStackTraceContaining("current transaction is aborted");

        assertThat(inquiryRepository.findById(inquiry.getId()).orElseThrow().getTitle()).isEqualTo("처음 제목");
    }

    @Test
    @DisplayName("작업이 실패한 뒤 세이브포인트로 되돌리는 것까지 실패해도 처음 원인이 그대로 나온다")
    void keepsOriginalCauseWhenUndoFails() {
        IllegalStateException originalFailure = new IllegalStateException("처음 원인");

        assertThatThrownBy(() -> transactionTemplate.executeWithoutResult(status ->
                notificationWriter.inSavepoint(() -> {
                    jdbcTemplate.execute("ROLLBACK");
                    throw originalFailure;
                }))).isSameAs(originalFailure);

        assertThat(originalFailure.getSuppressed()).hasSize(1);
    }

    @Test
    @DisplayName("원래 작업이 되돌려지면 함께 저장한 알림도 남지 않는다")
    void rollsBackTogetherWithTheWork() {
        Long userId = saveUserId();

        transactionTemplate.executeWithoutResult(status -> {
            notificationWriter.saveAllIfAbsent(List.of(command(userId, "되돌려질 알림", "key")));
            status.setRollbackOnly();
        });

        assertThat(storedTitles()).isEmpty();
    }

    @Test
    @DisplayName("트랜잭션 밖에서 부르면 조용히 유실하지 않고 예외를 낸다")
    void failsOutsideTransaction() {
        Long userId = saveUserId();

        assertThatThrownBy(() -> notificationWriter.saveAllIfAbsent(List.of(command(userId, "알림", "key"))))
                .isInstanceOf(IllegalTransactionStateException.class);
    }

    private Long versionOf(FederationInquiry inquiry) {
        return jdbcTemplate.queryForObject(
                "SELECT version FROM federation_inquiry WHERE id = ?", Long.class, inquiry.getId());
    }
}
