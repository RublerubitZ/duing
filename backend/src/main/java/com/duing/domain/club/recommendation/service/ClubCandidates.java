package com.duing.domain.club.recommendation.service;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Comparator;
import java.util.Iterator;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;

/** 모델에 보낼 후보 — 가까운 순서로 20곳까지. {@code open} 은 지금 지원할 수 있는 곳, {@code closed} 는 나머지다. */
record ClubCandidates(List<ClubProfile> open, List<ClubProfile> closed) {

    private static final int SIZE = 20;
    /** 한쪽이 이보다 적으면 그쪽의 가까운 곳으로 채운다. */
    private static final int LEAST_PER_SIDE = 5;

    static ClubCandidates of(List<ClubProfile> clubs, Set<Long> openClubIds, List<float[]> wishVectors,
                             Map<Long, float[]> vectorByClubId) {
        List<ClubProfile> nearestFirst = nearestFirst(clubs, wishVectors, vectorByClubId);
        Map<Boolean, List<ClubProfile>> clubsByOpen = nearestFirst.stream()
                .collect(Collectors.partitioningBy(club -> openClubIds.contains(club.clubId())));
        List<ClubProfile> open = clubsByOpen.get(true);
        List<ClubProfile> closed = clubsByOpen.get(false);
        long openCountInNearest = nearestFirst.stream().limit(SIZE)
                .filter(club -> openClubIds.contains(club.clubId())).count();
        int openCount = Math.clamp(openCountInNearest,
                Math.min(LEAST_PER_SIDE, open.size()), SIZE - Math.min(LEAST_PER_SIDE, closed.size()));
        return new ClubCandidates(
                open.stream().limit(openCount).toList(), closed.stream().limit(SIZE - openCount).toList());
    }

    /** 바라는 것마다 가까운 순서를 매겨 번갈아 뽑는다 — 한 활동의 동아리가 자리를 다 차지하지 않게. */
    private static List<ClubProfile> nearestFirst(List<ClubProfile> clubs, List<float[]> wishVectors,
                                                  Map<Long, float[]> vectorByClubId) {
        List<Iterator<ClubProfile>> rankings = wishVectors.stream()
                .map(wishVector -> clubs.stream()
                        .sorted(Comparator.comparingDouble(
                                club -> -similarity(wishVector, vectorByClubId.get(club.clubId()))))
                        .iterator())
                .toList();
        Set<ClubProfile> merged = new LinkedHashSet<>();
        while (merged.size() < clubs.size()) {
            for (Iterator<ClubProfile> ranking : rankings) {
                while (ranking.hasNext() && !merged.add(ranking.next())) {
                    // 다른 활동에서 이미 뽑힌 곳은 건너뛴다.
                }
            }
        }
        return new ArrayList<>(merged);
    }

    private static double similarity(float[] left, float[] right) {
        double sum = 0;
        for (int index = 0; index < left.length; index++) {
            sum += left[index] * right[index];
        }
        return sum;
    }
}
