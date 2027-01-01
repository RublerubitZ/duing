package com.duing.domain.club.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;

import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.stream.Collectors;
import java.util.stream.LongStream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;

class ClubCandidatesTest {

    @Test
    @DisplayName("가까운 순서로 20곳을 뽑아 모집 중과 아닌 곳으로 나눈다")
    void picksNearestTwenty() {
        ClubCandidates candidates = candidatesOf(50, idsBetween(1, 8));

        assertThat(idsOf(candidates.open())).containsExactlyElementsOf(sortedIds(1, 8));
        assertThat(idsOf(candidates.closed())).containsExactlyElementsOf(sortedIds(9, 20));
    }

    @Test
    @DisplayName("한쪽이 5곳보다 적으면 멀리 있어도 그쪽에서 5곳까지 채우고 합계는 20곳이다")
    void keepsAtLeastFivePerSide() {
        ClubCandidates fewOpen = candidatesOf(50, Set.of(2L, 31L, 35L, 40L, 45L, 50L));
        assertThat(idsOf(fewOpen.open())).containsExactly(2L, 31L, 35L, 40L, 45L);
        assertThat(idsOf(fewOpen.closed())).hasSize(15).startsWith(1L, 3L).endsWith(16L);

        ClubCandidates fewClosed = candidatesOf(50, idsBetween(1, 40));
        assertThat(idsOf(fewClosed.open())).containsExactlyElementsOf(sortedIds(1, 15));
        assertThat(idsOf(fewClosed.closed())).containsExactlyElementsOf(sortedIds(41, 45));
    }

    @Test
    @DisplayName("한쪽 전체가 5곳보다 적거나 동아리가 20곳보다 적으면 있는 만큼만 보낸다")
    void usesWhatExists() {
        ClubCandidates twoOpen = candidatesOf(50, Set.of(30L, 50L));
        assertThat(idsOf(twoOpen.open())).containsExactly(30L, 50L);
        assertThat(twoOpen.closed()).hasSize(18);

        ClubCandidates noneOpen = candidatesOf(50, Set.of());
        assertThat(noneOpen.open()).isEmpty();
        assertThat(noneOpen.closed()).hasSize(20);

        ClubCandidates small = candidatesOf(7, Set.of(7L));
        assertThat(idsOf(small.open())).containsExactly(7L);
        assertThat(small.closed()).hasSize(6);
    }

    @Test
    @DisplayName("고른 활동이 여럿이면 활동마다 번갈아 뽑고 같은 곳을 두 번 넣지 않는다")
    void alternatesBetweenInterests() {
        // 1~30 은 첫째 활동에, 31~60 은 둘째 활동에 가깝다. 60 은 두 활동 모두에 가장 가깝다.
        Map<Long, float[]> vectorByClubId = new HashMap<>();
        LongStream.rangeClosed(1, 30).forEach(clubId -> vectorByClubId.put(clubId, new float[] {1 - clubId / 100f, 0}));
        LongStream.rangeClosed(31, 59).forEach(clubId -> vectorByClubId.put(clubId, new float[] {0, 1 - clubId / 100f}));
        vectorByClubId.put(60L, new float[] {1, 1});

        ClubCandidates candidates = ClubCandidates.of(clubs(60), Set.of(),
                List.of(new float[] {1, 0}, new float[] {0, 1}), vectorByClubId);

        assertThat(idsOf(candidates.closed())).hasSize(20).doesNotHaveDuplicates()
                .startsWith(60L, 31L, 1L, 32L, 2L, 33L);
    }

    /** 번호가 작을수록 가까운 동아리들. */
    private static ClubCandidates candidatesOf(int clubCount, Set<Long> openClubIds) {
        Map<Long, float[]> vectorByClubId = LongStream.rangeClosed(1, clubCount).boxed()
                .collect(Collectors.toMap(clubId -> clubId, clubId -> new float[] {1 - clubId / 100f}));
        return ClubCandidates.of(clubs(clubCount), openClubIds, List.of(new float[] {1}), vectorByClubId);
    }

    private static List<ClubProfile> clubs(int clubCount) {
        return LongStream.rangeClosed(1, clubCount)
                .mapToObj(clubId -> ClubProfiles.profile(clubId, "동아리" + clubId, "소개")).toList();
    }

    private static Set<Long> idsBetween(long first, long last) {
        return Set.copyOf(sortedIds(first, last));
    }

    private static List<Long> sortedIds(long first, long last) {
        return LongStream.rangeClosed(first, last).boxed().toList();
    }

    private static List<Long> idsOf(List<ClubProfile> clubs) {
        return clubs.stream().map(ClubProfile::clubId).toList();
    }
}
