package com.duing.domain.club.recommendation.service;

import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.recommendation.service.dto.command.ClubInterest;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.global.ai.AiCallException;
import com.duing.global.ai.AiFeature;
import com.duing.global.ai.AiTextClient;
import java.time.Clock;
import java.time.Duration;
import java.time.Instant;
import java.util.EnumMap;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import java.util.concurrent.locks.ReentrantLock;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataAccessException;
import org.springframework.stereotype.Component;
import org.springframework.transaction.TransactionException;

/**
 * 추천할 동아리의 글과 벡터 — 메모리에만 두고 한 시간마다 글이 바뀐 곳만 다시 만든다(164곳이면 1MB 가 안 된다).
 * 모집 상태는 여기 두지 않는다. 묵은 값으로 마감한 곳을 "지금 지원" 에 올리지 않게 요청마다 새로 읽는다.
 */
@Slf4j
@Component
@RequiredArgsConstructor
public class ClubCatalog {

    private static final Duration REFRESH_INTERVAL = Duration.ofHours(1);
    private static final Duration RETRY_INTERVAL = Duration.ofMinutes(5);
    private static final Duration BUILD_TIMEOUT = Duration.ofSeconds(10);
    // 모델이 한 번에 100건까지 받는다. 동아리 164곳과 활동 9개가 두 묶음에 든다.
    static final int BATCH_SIZE = 90;

    private final ClubRepository clubRepository;
    private final AiTextClient aiTextClient;
    private final Clock clock;
    private final ReentrantLock refreshLock = new ReentrantLock();
    // refreshLock 안에서만 바꾼다. 일부 묶음만 받았어도 남겨 다음 요청이 이어서 만든다.
    private final Map<String, float[]> vectorByText = new ConcurrentHashMap<>();
    private volatile Snapshot snapshot;
    private volatile Instant refreshAt = Instant.MIN;

    /**
     * 벡터는 모두 동아리 벡터의 평균을 뺀 값이다 — 빼지 않으면 소개가 두루뭉술한 몇 곳이 어떤 문장에도 끼어든다.
     */
    record Snapshot(List<ClubProfile> clubs, Map<Long, float[]> vectorByClubId,
                    Map<ClubInterest, float[]> vectorByInterest, float[] mean) {

        float[] centered(float[] rawVector) {
            return subtractMean(rawVector, mean);
        }
    }

    /** 첫 목록이 다 차기 전에는 실패다(절반의 동아리로 고르지 않게). 갱신 중이거나 갱신에 실패하면 옛 목록을 준다. */
    Snapshot get(CallDeadline deadline) {
        Snapshot current = snapshot;
        if (current != null && clock.instant().isBefore(refreshAt)) {
            return current;
        }
        boolean isLocked = current == null
                ? lockWithin(deadline.remainingUpTo(BUILD_TIMEOUT))
                : refreshLock.tryLock();
        if (!isLocked) {
            if (current != null) {
                return current;
            }
            throw new AiCallException(AiCallException.Reason.NOT_EXECUTED);
        }
        try {
            boolean isRefreshedMeanwhile = snapshot != null && clock.instant().isBefore(refreshAt);
            return isRefreshedMeanwhile ? snapshot : refresh(deadline);
        } finally {
            refreshLock.unlock();
        }
    }

    /** 테스트 격리용 — 동아리가 메모리에 남으므로 매 테스트 전에 비운다. */
    public void reset() {
        refreshLock.lock();
        try {
            vectorByText.clear();
            snapshot = null;
            refreshAt = Instant.MIN;
        } finally {
            refreshLock.unlock();
        }
    }

    private boolean lockWithin(Duration timeout) {
        try {
            return refreshLock.tryLock(timeout.toMillis(), TimeUnit.MILLISECONDS);
        } catch (InterruptedException interruption) {
            Thread.currentThread().interrupt();
            return false;
        }
    }

    private Snapshot refresh(CallDeadline deadline) {
        try {
            return rebuild(deadline);
        } catch (AiCallException callFailure) {
            Snapshot oldSnapshot = oldSnapshotOrThrow(callFailure);
            log.warn("[AI 추천] 동아리 목록 갱신 실패({}) — 옛 목록을 쓴다.", callFailure.getReason());
            return oldSnapshot;
        } catch (DataAccessException | TransactionException databaseFailure) {
            Snapshot oldSnapshot = oldSnapshotOrThrow(databaseFailure);
            log.warn("[AI 추천] 동아리 목록 갱신 실패(DB 오류) — 옛 목록을 쓴다.", databaseFailure);
            return oldSnapshot;
        }
    }

    private Snapshot oldSnapshotOrThrow(RuntimeException refreshFailure) {
        if (snapshot == null) {
            throw refreshFailure;
        }
        refreshAt = clock.instant().plus(RETRY_INTERVAL);
        return snapshot;
    }

    private Snapshot rebuild(CallDeadline deadline) {
        List<ClubProfile> clubs = clubRepository.findAllByStatus(ClubStatus.ACTIVE).stream().map(ClubProfile::of).toList();
        Set<String> texts = new LinkedHashSet<>();
        for (ClubInterest interest : ClubInterest.values()) {
            texts.add(interest.getDescription());
        }
        clubs.forEach(club -> texts.add(club.document()));
        vectorByText.keySet().retainAll(texts);
        List<String> newTexts = texts.stream().filter(text -> !vectorByText.containsKey(text)).toList();
        embedAll(newTexts, deadline);
        snapshot = snapshotOf(clubs);
        refreshAt = clock.instant().plus(REFRESH_INTERVAL);
        log.info("[AI 추천] 동아리 목록 갱신 — {}곳, 새로 만든 벡터 {}건", clubs.size(), newTexts.size());
        return snapshot;
    }

    private void embedAll(List<String> texts, CallDeadline deadline) {
        if (texts.isEmpty()) {
            return;
        }
        Duration timeout = deadline.remainingUpTo(BUILD_TIMEOUT);
        AtomicReference<RuntimeException> failure = new AtomicReference<>();
        // close() 가 모든 묶음이 끝날 때까지 기다린다.
        try (ExecutorService executor = Executors.newVirtualThreadPerTaskExecutor()) {
            for (int start = 0; start < texts.size(); start += BATCH_SIZE) {
                List<String> batch = texts.subList(start, Math.min(start + BATCH_SIZE, texts.size()));
                executor.execute(() -> {
                    try {
                        List<float[]> vectors = aiTextClient.embed(AiFeature.CLUB_RECOMMENDATION, batch, timeout);
                        for (int index = 0; index < batch.size(); index++) {
                            vectorByText.put(batch.get(index), toUnit(vectors.get(index)));
                        }
                    } catch (RuntimeException batchFailure) {
                        failure.set(batchFailure);
                    }
                });
            }
        }
        if (failure.get() != null) {
            throw failure.get();
        }
    }

    private Snapshot snapshotOf(List<ClubProfile> clubs) {
        List<float[]> clubVectors = clubs.stream().map(club -> vectorByText.get(club.document())).toList();
        float[] mean = meanOf(clubVectors, vectorByText.get(ClubInterest.SPORTS.getDescription()).length);
        Map<Long, float[]> vectorByClubId = new HashMap<>();
        for (int index = 0; index < clubs.size(); index++) {
            vectorByClubId.put(clubs.get(index).clubId(), subtractMean(clubVectors.get(index), mean));
        }
        Map<ClubInterest, float[]> vectorByInterest = new EnumMap<>(ClubInterest.class);
        for (ClubInterest interest : ClubInterest.values()) {
            vectorByInterest.put(interest, subtractMean(vectorByText.get(interest.getDescription()), mean));
        }
        return new Snapshot(clubs, vectorByClubId, vectorByInterest, mean);
    }

    private static float[] meanOf(List<float[]> vectors, int size) {
        float[] mean = new float[size];
        for (float[] vector : vectors) {
            for (int index = 0; index < size; index++) {
                mean[index] += vector[index] / vectors.size();
            }
        }
        return mean;
    }

    private static float[] subtractMean(float[] rawVector, float[] mean) {
        float[] centered = toUnit(rawVector);
        for (int index = 0; index < centered.length; index++) {
            centered[index] -= mean[index];
        }
        return toUnit(centered);
    }

    private static float[] toUnit(float[] vector) {
        double squareSum = 0;
        for (float component : vector) {
            squareSum += component * component;
        }
        float length = squareSum == 0 ? 1 : (float) Math.sqrt(squareSum);
        float[] unit = new float[vector.length];
        for (int index = 0; index < vector.length; index++) {
            unit[index] = vector[index] / length;
        }
        return unit;
    }
}
