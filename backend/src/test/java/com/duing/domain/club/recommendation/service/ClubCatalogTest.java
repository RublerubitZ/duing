package com.duing.domain.club.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.assertj.core.api.Assertions.within;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.reset;

import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.recommendation.service.dto.command.ClubInterest;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.global.ai.AiCallException;
import com.duing.global.ai.AiFeature;
import com.duing.global.ai.AiTextClient;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CopyOnWriteArrayList;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.IntStream;
import java.util.stream.LongStream;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.Timeout;
import org.junit.jupiter.api.extension.ExtendWith;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.MethodSource;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.dao.QueryTimeoutException;
import org.springframework.transaction.CannotCreateTransactionException;

@Timeout(30)
@ExtendWith(OutputCaptureExtension.class)
class ClubCatalogTest {

    private final MutableClock clock = new MutableClock();
    private final ClubRepository clubRepository = mock(ClubRepository.class);
    private final EmbeddingClient embeddingClient = new EmbeddingClient();
    private final ClubCatalog clubCatalog = new ClubCatalog(clubRepository, embeddingClient, clock);

    @Test
    @DisplayName("동아리 글과 활동 설명을 90건씩 나눠 벡터로 만들고, 한 시간 동안은 다시 만들지 않는다")
    void buildsOncePerHour() {
        givenClubs(clubs(164));

        ClubCatalog.Snapshot snapshot = clubCatalog.get(deadline());
        clock.advance(Duration.ofMinutes(59));

        assertThat(clubCatalog.get(deadline())).isSameAs(snapshot);
        assertThat(snapshot.clubs()).hasSize(164);
        assertThat(snapshot.vectorByClubId()).hasSize(164);
        assertThat(snapshot.vectorByInterest()).hasSize(ClubInterest.values().length);
        assertThat(embeddingClient.batches).extracting(List::size).containsExactlyInAnyOrder(90, 83);
    }

    @Test
    @DisplayName("한 시간이 지나면 글이 바뀐 동아리만 다시 만들고, 없어진 동아리는 목록에서 빠진다")
    void refreshesChangedTextsOnly() {
        givenClubs(clubs(3));
        clubCatalog.get(deadline());
        embeddingClient.batches.clear();
        givenClubs(List.of(ClubProfiles.club(1L, "동아리1", "소개1"), ClubProfiles.club(2L, "동아리2", "바뀐 소개")));

        clock.advance(Duration.ofHours(1));
        ClubCatalog.Snapshot snapshot = clubCatalog.get(deadline());

        assertThat(embeddingClient.batches).containsExactly(List.of("동아리2. 취미. 바뀐 소개"));
        assertThat(snapshot.clubs()).extracting(ClubProfile::clubId).containsExactly(1L, 2L);
    }

    @Test
    @DisplayName("처음 만들 때 한 묶음이라도 실패하면 실패이고, 다음 요청은 못 받은 묶음만 다시 받는다")
    void continuesFromReceivedBatches() {
        givenClubs(clubs(164));
        embeddingClient.beforeEmbed = texts -> {
            if (texts.size() < ClubCatalog.BATCH_SIZE) {
                throw new AiCallException(AiCallException.Reason.FAILED);
            }
        };
        assertThatThrownBy(() -> clubCatalog.get(deadline())).isInstanceOf(AiCallException.class);
        embeddingClient.batches.clear();
        embeddingClient.beforeEmbed = texts -> { };

        assertThat(clubCatalog.get(deadline()).clubs()).hasSize(164);
        assertThat(embeddingClient.batches).extracting(List::size).containsExactly(83);
    }

    @Test
    @DisplayName("갱신에 실패하면 옛 목록을 쓰고 5분 뒤에 다시 시도한다")
    void keepsOldListWhenRefreshFails() {
        givenClubs(clubs(3));
        ClubCatalog.Snapshot oldSnapshot = clubCatalog.get(deadline());
        givenClubs(clubs(4));
        embeddingClient.beforeEmbed = texts -> {
            throw new AiCallException(AiCallException.Reason.TOTAL_LIMIT);
        };

        clock.advance(Duration.ofHours(1));
        assertThat(clubCatalog.get(deadline())).isSameAs(oldSnapshot);

        embeddingClient.beforeEmbed = texts -> { };
        clock.advance(Duration.ofMinutes(4));
        assertThat(clubCatalog.get(deadline())).isSameAs(oldSnapshot);
        clock.advance(Duration.ofMinutes(1));
        assertThat(clubCatalog.get(deadline()).clubs()).hasSize(4);
    }

    @ParameterizedTest
    @MethodSource("databaseFailures")
    @DisplayName("갱신하다 DB 조회가 실패해도 원인을 로그에 남기고 옛 목록을 쓰며, 5분 뒤에 다시 시도한다")
    void keepsOldListWhenDatabaseFails(RuntimeException databaseFailure, CapturedOutput output) {
        givenClubs(clubs(3));
        ClubCatalog.Snapshot oldSnapshot = clubCatalog.get(deadline());
        given(clubRepository.findAllByStatus(ClubStatus.ACTIVE)).willThrow(databaseFailure);

        clock.advance(Duration.ofHours(1));
        assertThat(clubCatalog.get(deadline())).isSameAs(oldSnapshot);
        assertThat(output).contains("동아리 목록 갱신 실패", databaseFailure.getMessage(), "\tat ");

        reset(clubRepository);
        givenClubs(clubs(4));
        clock.advance(Duration.ofMinutes(4));
        assertThat(clubCatalog.get(deadline())).isSameAs(oldSnapshot);
        clock.advance(Duration.ofMinutes(1));
        assertThat(clubCatalog.get(deadline()).clubs()).hasSize(4);
    }

    @ParameterizedTest
    @MethodSource("databaseFailures")
    @DisplayName("옛 목록이 없을 때 DB 조회가 실패하면 그대로 실패한다")
    void failsWhenDatabaseFailsWithoutOldList(RuntimeException databaseFailure) {
        given(clubRepository.findAllByStatus(ClubStatus.ACTIVE)).willThrow(databaseFailure);

        assertThatThrownBy(() -> clubCatalog.get(deadline())).isSameAs(databaseFailure);
    }

    @Test
    @DisplayName("DB 오류가 아닌 예외는 옛 목록이 있어도 숨기지 않는다")
    void doesNotHideProgrammingError() {
        givenClubs(clubs(3));
        clubCatalog.get(deadline());
        IllegalStateException programmingError = new IllegalStateException("버그");
        given(clubRepository.findAllByStatus(ClubStatus.ACTIVE)).willThrow(programmingError);

        clock.advance(Duration.ofHours(1));

        assertThatThrownBy(() -> clubCatalog.get(deadline())).isSameAs(programmingError);
    }

    @Test
    @DisplayName("처음에 여러 요청이 겹쳐도 한 번만 만들고, 갱신 중에 온 요청은 옛 목록으로 바로 답한다")
    void buildsOnceForConcurrentRequests() throws Exception {
        givenClubs(clubs(3));
        CountDownLatch building = new CountDownLatch(1);
        CountDownLatch canFinish = new CountDownLatch(1);
        embeddingClient.beforeEmbed = texts -> {
            building.countDown();
            awaitQuietly(canFinish);
        };
        List<CompletableFuture<ClubCatalog.Snapshot>> requests = IntStream.range(0, 5)
                .mapToObj(count -> CompletableFuture.supplyAsync(() -> clubCatalog.get(deadline()), Thread::startVirtualThread))
                .toList();
        assertThat(building.await(10, TimeUnit.SECONDS)).isTrue();
        canFinish.countDown();
        ClubCatalog.Snapshot firstSnapshot = requests.getFirst().get(10, TimeUnit.SECONDS);
        assertThat(requests).allSatisfy(request -> assertThat(request.get(10, TimeUnit.SECONDS)).isSameAs(firstSnapshot));
        assertThat(embeddingClient.batches).hasSize(1);

        givenClubs(clubs(4));
        clock.advance(Duration.ofHours(1));
        CountDownLatch refreshing = new CountDownLatch(1);
        CountDownLatch canFinishRefresh = new CountDownLatch(1);
        embeddingClient.beforeEmbed = texts -> {
            refreshing.countDown();
            awaitQuietly(canFinishRefresh);
        };
        CompletableFuture<ClubCatalog.Snapshot> refresh =
                CompletableFuture.supplyAsync(() -> clubCatalog.get(deadline()), Thread::startVirtualThread);
        assertThat(refreshing.await(10, TimeUnit.SECONDS)).isTrue();

        assertThat(clubCatalog.get(deadline())).isSameAs(firstSnapshot);

        canFinishRefresh.countDown();
        assertThat(refresh.get(10, TimeUnit.SECONDS).clubs()).hasSize(4);
    }

    @Test
    @DisplayName("벡터에서 모든 동아리의 평균을 뺀다 — 두루뭉술한 글이 어떤 문장에도 가깝게 나오지 않게")
    void subtractsMeanOfClubs() {
        givenClubs(List.of(ClubProfiles.club(1L, "가", null), ClubProfiles.club(2L, "나", null)));
        embeddingClient.vectorOf = text -> text.startsWith("가") ? new float[] {2, 0} : new float[] {0, 3};

        ClubCatalog.Snapshot snapshot = clubCatalog.get(deadline());

        float half = (float) Math.sqrt(0.5);
        assertThat(snapshot.vectorByClubId().get(1L)).containsExactly(new float[] {half, -half}, within(1e-6f));
        assertThat(snapshot.vectorByClubId().get(2L)).containsExactly(new float[] {-half, half}, within(1e-6f));
        assertThat(snapshot.centered(new float[] {9, 0})).containsExactly(new float[] {half, -half}, within(1e-6f));
    }

    /** 조회 자체의 실패와, 연결을 얻지 못해 트랜잭션을 열지 못한 실패는 예외 갈래가 다르다. */
    private static Stream<RuntimeException> databaseFailures() {
        return Stream.of(new QueryTimeoutException("조회 시간 초과"), new CannotCreateTransactionException("연결 없음"));
    }

    private CallDeadline deadline() {
        return CallDeadline.after(clock, Duration.ofSeconds(25));
    }

    private void givenClubs(List<Club> clubs) {
        given(clubRepository.findAllByStatus(ClubStatus.ACTIVE)).willReturn(clubs);
    }

    private static List<Club> clubs(int count) {
        return LongStream.rangeClosed(1, count)
                .mapToObj(clubId -> ClubProfiles.club(clubId, "동아리" + clubId, "소개" + clubId)).toList();
    }

    private static void awaitQuietly(CountDownLatch latch) {
        try {
            latch.await(10, TimeUnit.SECONDS);
        } catch (InterruptedException interruption) {
            Thread.currentThread().interrupt();
        }
    }

    /** 받은 묶음을 적어 두는 가짜. */
    private static class EmbeddingClient implements AiTextClient {

        private final List<List<String>> batches = new CopyOnWriteArrayList<>();
        private volatile Consumer<List<String>> beforeEmbed = texts -> { };
        private volatile Function<String, float[]> vectorOf = text -> new float[] {text.length(), 1};

        @Override
        public boolean isEnabled() {
            return true;
        }

        @Override
        public String complete(AiFeature feature, String systemPrompt, String userPrompt, Duration timeout) {
            throw new UnsupportedOperationException();
        }

        @Override
        public List<float[]> embed(AiFeature feature, List<String> texts, Duration timeout) {
            batches.add(new ArrayList<>(texts));
            beforeEmbed.accept(texts);
            return texts.stream().map(vectorOf).toList();
        }
    }
}
