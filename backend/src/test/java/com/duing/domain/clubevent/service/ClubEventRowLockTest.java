package com.duing.domain.clubevent.service;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubevent.exception.ClubEventException;
import com.duing.domain.clubevent.repository.ClubEventRepository;
import com.duing.domain.clubevent.service.dto.command.ChangePublicEventHiddenCommand;
import com.duing.domain.clubevent.service.dto.command.CreateClubEventCommand;
import com.duing.domain.clubevent.service.dto.command.DeletePublicEventByAdminCommand;
import com.duing.domain.clubevent.service.dto.command.EditPublicEventByAdminCommand;
import com.duing.domain.clubevent.service.dto.command.UpdateClubEventCommand;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.file.FilePurpose;
import com.duing.global.file.entity.UploadedObject;
import com.duing.global.file.repository.UploadedObjectRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 총동연 내리기가 커밋되기 직전에 들어온 다른 쓰기가 내린 표시를 옛 값으로 덮지 않는지,
 * 폐쇄가 행사 삭제·포스터 교체와 겹쳐도 교착하거나 옛 포스터만 놓지 않는지 본다.
 * 기법은 ClubWritePathsRowLockTest 와 같다 — 경쟁 트랜잭션이 행을 쥔 채 멈춘 사이 요청을 보내고, 풀린 뒤의 결과로 판정한다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class ClubEventRowLockTest extends IntegrationTestBase {

    private static final String POSTER_KEY = "global-event/cover/lock.jpg";

    @Autowired ClubEventService clubEventService;
    @Autowired AdminPublicEventService adminPublicEventService;
    @Autowired ClubEventRepository clubEventRepository;
    @Autowired UploadedObjectRepository uploadedObjectRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired JdbcTemplate jdbcTemplate;

    private Long clubId;
    private Long adminId;
    private Long eventId;

    @BeforeEach
    void setUp() {
        adminId = userRepository.save(UserFixture.admin()).getId();
        clubId = clubRepository.save(ClubFixture.academic("겹침 동아리")).getId();
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", clubId);
        // 추적 행이 있어야 포스터를 놓을 때 그 행을 실제로 잠근다.
        uploadedObjectRepository.save(
                UploadedObject.pending(POSTER_KEY, FilePurpose.GLOBAL_EVENT_COVER, adminId, Instant.now()));
        LocalDateTime startAt = LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(3).atTime(19, 0);
        eventId = clubEventService.create(new CreateClubEventCommand(clubId, adminId, "정기공연", "설명",
                startAt, startAt.plusHours(2), "대강당", true, "/files/stub/" + POSTER_KEY, null));
    }

    private void hide() {
        adminPublicEventService.changeHidden(new ChangePublicEventHiddenCommand(eventId, adminId, true, "사유"));
    }

    private Map<String, Object> eventRow() {
        return jdbcTemplate.queryForMap(
                "SELECT title, public_hidden_at, deleted_at FROM club_event WHERE id = ?", eventId);
    }

    private String posterStatus(String storageKey) {
        return jdbcTemplate.queryForObject(
                "SELECT status FROM uploaded_object WHERE storage_key = ?", String.class, storageKey);
    }

    private int actionCount() {
        return jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM club_promotion_admin_action WHERE target_id = ?", Integer.class, eventId);
    }

    @Test
    @DisplayName("총동연이 내리는 순간 운영진이 저장해도 내린 표시가 남고 운영진의 수정도 저장된다")
    void operatorUpdateKeepsHiddenMark() throws Exception {
        Outcome outcome = requestWhileRivalHolds(this::hide, () -> clubEventService.update(
                new UpdateClubEventCommand(clubId, eventId, "가을 공연", null, null, null, null, null, null, null)));

        assertThat(outcome.rivalFailure()).isNull();
        assertThat(outcome.requestFailure()).isNull();
        assertThat(eventRow()).containsEntry("title", "가을 공연");
        assertThat(eventRow().get("public_hidden_at")).as("내린 표시가 운영진 수정의 옛 값으로 덮이면 안 된다").isNotNull();
    }

    @Test
    @DisplayName("총동연 두 명이 동시에 내리면 한 번만 처리되고 기록도 한 줄이다")
    void concurrentHideIsRecordedOnce() throws Exception {
        Outcome outcome = requestWhileRivalHolds(this::hide, this::hide);

        assertThat(outcome.rivalFailure()).isNull();
        assertThat(outcome.requestFailure()).isInstanceOf(ClubEventException.HiddenStateUnchangedException.class);
        assertThat(actionCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("운영진이 지우는 순간 총동연이 내리면 지운 행사로 보고 기록을 남기지 않는다")
    void hideAfterDeleteIsNotFound() throws Exception {
        Outcome outcome = requestWhileRivalHolds(() -> clubEventService.delete(clubId, eventId), this::hide);

        assertThat(outcome.rivalFailure()).isNull();
        assertThat(outcome.requestFailure()).isInstanceOf(ClubEventException.ClubEventNotFoundException.class);
        assertThat(eventRow().get("deleted_at")).isNotNull();
        assertThat(actionCount()).isZero();
    }

    @Test
    @DisplayName("총동연이 행사를 지우는 도중 동아리가 폐쇄돼도 둘 다 끝나고, 행사는 지워지고 포스터를 놓으며 기록은 한 줄이다")
    void adminDeleteAndClubClosureDoNotDeadlock() throws Exception {
        // 삭제가 행사 행만 잠그고 포스터 행은 아직 잠그지 않은 틈에 폐쇄가 들어온다.
        Outcome outcome = requestWhileRivalHolds(
                () -> clubEventRepository.findByIdForUpdate(eventId).orElseThrow(),
                () -> adminPublicEventService.delete(new DeletePublicEventByAdminCommand(eventId, adminId, "사유")),
                () -> clubEventService.removeAllOnClubClosure(clubId));

        assertThat(outcome.rivalFailure()).as("총동연 삭제").isNull();
        assertThat(outcome.requestFailure()).as("동아리 폐쇄").isNull();
        assertThat(eventRow().get("deleted_at")).isNotNull();
        assertThat(posterStatus(POSTER_KEY)).isEqualTo("RELEASED");
        assertThat(actionCount()).isEqualTo(1);
    }

    @Test
    @DisplayName("총동연이 포스터를 바꾸는 순간 동아리가 폐쇄되면 바꾼 새 포스터를 놓는다")
    void clubClosureReleasesReplacedPoster() throws Exception {
        String newPosterKey = "global-event/cover/replaced.jpg";
        uploadedObjectRepository.save(
                UploadedObject.pending(newPosterKey, FilePurpose.GLOBAL_EVENT_COVER, adminId, Instant.now()));

        Outcome outcome = requestWhileRivalHolds(
                () -> adminPublicEventService.edit(new EditPublicEventByAdminCommand(eventId, adminId,
                        null, null, null, null, null, "/files/stub/" + newPosterKey, null, "사유")),
                () -> clubEventService.removeAllOnClubClosure(clubId));

        assertThat(outcome.rivalFailure()).as("총동연 수정").isNull();
        assertThat(outcome.requestFailure()).as("동아리 폐쇄").isNull();
        assertThat(eventRow().get("deleted_at")).isNotNull();
        assertThat(posterStatus(newPosterKey)).as("폐쇄가 옛 포스터만 놓으면 새 파일이 영영 남는다").isEqualTo("RELEASED");
    }

    private record Outcome(Throwable rivalFailure, Throwable requestFailure) {}

    private Outcome requestWhileRivalHolds(Runnable rivalWork, Runnable request) throws Exception {
        return requestWhileRivalHolds(rivalWork, () -> { }, request);
    }

    /** rivalRest 는 요청이 잠금 대기에 들어간 뒤 경쟁 트랜잭션이 커밋 전에 이어서 할 일이다. */
    private Outcome requestWhileRivalHolds(Runnable rivalWork, Runnable rivalRest, Runnable request) throws Exception {
        CountDownLatch rivalHoldsLock = new CountDownLatch(1);
        CountDownLatch rivalMayCommit = new CountDownLatch(1);
        ExecutorService executor = Executors.newFixedThreadPool(2);
        try {
            Future<Throwable> rival = executor.submit(capture(() -> transactionTemplate.executeWithoutResult(transaction -> {
                rivalWork.run();
                transaction.flush();
                rivalHoldsLock.countDown();
                awaitQuietly(rivalMayCommit);
                rivalRest.run();
            })));
            assertThat(rivalHoldsLock.await(15, TimeUnit.SECONDS)).as("경쟁 트랜잭션이 잠금을 쥔 채 멈춤").isTrue();
            Future<Throwable> requesting = executor.submit(capture(request));
            awaitBlockedLock();
            rivalMayCommit.countDown();
            return new Outcome(rival.get(30, TimeUnit.SECONDS), requesting.get(30, TimeUnit.SECONDS));
        } finally {
            rivalMayCommit.countDown();
            executor.shutdownNow();
        }
    }

    private static Callable<Throwable> capture(Runnable work) {
        return () -> {
            try {
                work.run();
                return null;
            } catch (Throwable failure) {
                return failure;
            }
        };
    }

    private void awaitBlockedLock() {
        long deadline = System.nanoTime() + TimeUnit.SECONDS.toNanos(10);
        while (System.nanoTime() < deadline) {
            Integer blocked = jdbcTemplate.queryForObject("""
                    SELECT COUNT(*) FROM pg_locks
                     WHERE NOT granted AND pid <> pg_backend_pid() AND locktype IN ('transactionid', 'tuple')
                    """, Integer.class);
            if (blocked != null && blocked > 0) {
                return;
            }
            try {
                Thread.sleep(50);
            } catch (InterruptedException interrupted) {
                Thread.currentThread().interrupt();
                throw new IllegalStateException(interrupted);
            }
        }
        throw new IllegalStateException("요청이 제한 시간 안에 행 잠금 대기에 들어가지 않았다.");
    }

    private static void awaitQuietly(CountDownLatch latch) {
        try {
            latch.await(20, TimeUnit.SECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException(interrupted);
        }
    }
}
