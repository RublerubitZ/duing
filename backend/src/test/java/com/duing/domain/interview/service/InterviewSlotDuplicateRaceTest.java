package com.duing.domain.interview.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.mockingDetails;

import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.InterviewRoundFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.interview.controller.InterviewControllerTestSupport;
import com.duing.domain.interview.entity.InterviewRound;
import com.duing.domain.interview.entity.RoundStatus;
import com.duing.domain.interview.exception.InterviewException;
import com.duing.domain.interview.repository.InterviewRoundRepository;
import com.duing.domain.interview.repository.InterviewSlotRepository;
import com.duing.domain.interview.service.dto.command.CreateInterviewSlotsCommand;
import com.duing.domain.recruitment.entity.Recruitment;
import com.duing.domain.user.entity.User;
import java.time.LocalDateTime;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.mockito.stubbing.Answer;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 두 운영진이 같은 순간에 같은 면접 시간을 만들 때 하나만 성공하는지 검증한다.
 *
 * <p>첫 요청은 시간을 저장한 채 커밋하지 않고 멈추고, 둘째 요청이 라운드 잠금 조회에 닿으면(스파이가 두 번째 조회에서
 * 여는 래치) 커밋한다 — 둘째가 잠금 앞에서 시간 목록을 읽거나 아예 잠그지 않으면 커밋 전 목록을 보고 한 벌을 더 만든다.
 * 래치로만 순서를 강제하므로 sleep 이 없다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class InterviewSlotDuplicateRaceTest extends InterviewControllerTestSupport {

    private static final long LATCH_TIMEOUT_SECONDS = 15;
    private static final long TASK_TIMEOUT_SECONDS = 30;

    @MockitoSpyBean InterviewRoundRepository roundRepositorySpy;
    @Autowired InterviewSlotService slotService;
    @Autowired InterviewSlotRepository interviewSlotRepository;
    @Autowired TransactionTemplate transactionTemplate;

    private ExecutorService executor;
    private User leader;
    private InterviewRound round;

    @BeforeEach
    void setUp() {
        leader = saveUser("리더");
        Club club = saveActiveClub("중복시간동아리");
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        Recruitment recruitment = saveInterviewRecruitment(club, "중복시간모집");
        round = interviewRoundRepository.save(InterviewRoundFixture.withStatus(
                recruitment.getId(), LocalDateTime.now().plusDays(3), null, RoundStatus.DRAFT));
        executor = Executors.newFixedThreadPool(2);
    }

    @AfterEach
    void tearDown() {
        executor.shutdownNow();
    }

    @Test
    @DisplayName("두 요청이 같은 면접 시간을 동시에 만들면 하나만 성공하고 시간은 한 벌만 남는다")
    void concurrentSameTimeCreationKeepsOneSet() throws Exception {
        LocalDateTime startTime = LocalDateTime.of(2027, 1, 5, 18, 0);
        CreateInterviewSlotsCommand createCommand = new CreateInterviewSlotsCommand(round.getId(), leader.getId(),
                List.of(new CreateInterviewSlotsCommand.SlotItem(startTime, startTime.plusMinutes(30), 1),
                        new CreateInterviewSlotsCommand.SlotItem(
                                startTime.plusMinutes(30), startTime.plusMinutes(60), 1)));
        CountDownLatch firstSaved = new CountDownLatch(1);
        CountDownLatch secondReachedLockQuery = new CountDownLatch(1);
        AtomicInteger lockQueryCount = new AtomicInteger();
        // 리포지토리는 JDK 프록시라 Spring 이 위임 스파이로 만든다 — callRealMethod 대신 기본 응답(실제 리포지토리 위임)을 부른다.
        Answer<?> realRepository = mockingDetails(roundRepositorySpy).getMockCreationSettings().getDefaultAnswer();
        doAnswer(invocation -> {
            if (lockQueryCount.incrementAndGet() == 2) {
                secondReachedLockQuery.countDown();
            }
            return realRepository.answer(invocation);
        }).when(roundRepositorySpy).findByIdForUpdate(round.getId());

        Future<?> firstRequest = executor.submit(() -> transactionTemplate.executeWithoutResult(transactionStatus -> {
            slotService.createSlots(createCommand);
            firstSaved.countDown();
            awaitOrThrow(secondReachedLockQuery);
        }));
        Future<Throwable> secondRequest = executor.submit(() -> {
            try {
                awaitOrThrow(firstSaved);
                slotService.createSlots(createCommand);
                return null;
            } catch (Throwable createFailure) {
                return createFailure;
            }
        });

        Throwable secondFailure = secondRequest.get(TASK_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        try {
            firstRequest.get(TASK_TIMEOUT_SECONDS, TimeUnit.SECONDS);
        } catch (ExecutionException firstFailure) {
            AssertionError notCommitted = new AssertionError(
                    "첫 요청이 커밋되지 못했다 — 둘째 요청이 잠금 조회(findByIdForUpdate)에 닿지 않았을 수 있다",
                    firstFailure.getCause());
            if (secondFailure != null) {
                notCommitted.addSuppressed(secondFailure);
            }
            throw notCommitted;
        }

        assertThat(secondFailure).isInstanceOf(InterviewException.DuplicateSlotTime.class);
        assertThat(interviewSlotRepository.countByRoundId(round.getId())).isEqualTo(2);
    }

    private static void awaitOrThrow(CountDownLatch latch) {
        try {
            if (!latch.await(LATCH_TIMEOUT_SECONDS, TimeUnit.SECONDS)) {
                throw new IllegalStateException("동시성 테스트 래치가 시간 내에 열리지 않았습니다.");
            }
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
            throw new IllegalStateException("동시성 테스트 래치 대기가 중단되었습니다.", interrupted);
        }
    }
}
