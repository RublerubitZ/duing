package com.duing.domain.club.recommendation.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.BDDMockito.given;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;

import com.duing.common.fixture.UserFixture;
import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.recommendation.exception.ClubRecommendationException;
import com.duing.domain.club.recommendation.service.dto.command.CreateClubRecommendationCommand;
import com.duing.domain.club.recommendation.service.dto.query.ClubRecommendationQuery;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.ai.AiCallException;
import com.duing.global.ai.AiDailyQuota;
import com.duing.global.ai.AiFeature;
import com.duing.global.ai.AiRecommendationProperties;
import com.duing.global.ai.AiTextClient;
import com.fasterxml.jackson.databind.ObjectMapper;
import java.time.Duration;
import java.util.List;
import java.util.Optional;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.test.util.ReflectionTestUtils;

class GeneralClubRecommendationServiceTest {

    private static final CreateClubRecommendationCommand WISH = new CreateClubRecommendationCommand(1L, null, "별 보기");

    private final MutableClock clock = new MutableClock();
    private final AiTextClient aiTextClient = mock(AiTextClient.class);
    private final AiDailyQuota aiDailyQuota = new AiDailyQuota(clock);
    private final UserRepository userRepository = mock(UserRepository.class);
    private final ClubRepository clubRepository = mock(ClubRepository.class);
    private final ClubMemberRepository clubMemberRepository = mock(ClubMemberRepository.class);

    @Test
    @DisplayName("추천 스위치가 꺼져 있으면 AI 가 켜져 있어도 거절한다")
    void requiresOwnSwitch() {
        given(aiTextClient.isEnabled()).willReturn(true);

        assertThatThrownBy(() -> serviceWithSwitch("").recommend(WISH))
                .isInstanceOf(ClubRecommendationException.DisabledException.class);
        verifyNoInteractions(userRepository);
    }

    @ParameterizedTest
    @ValueSource(longs = {11_000, 8_501})
    @DisplayName("고르기 직전에 남은 시간이 8초가 안 되면 고르기를 부르지 않고 횟수를 돌려준다")
    void stopsBeforePickWhenTimeIsUp(long embedMillis) {
        User student = UserFixture.unique();
        ReflectionTestUtils.setField(student, "id", 1L);
        given(aiTextClient.isEnabled()).willReturn(true);
        given(userRepository.findById(1L)).willReturn(Optional.of(student));
        given(clubRepository.findAllByStatus(ClubStatus.ACTIVE)).willReturn(List.of(ClubProfiles.club(7L, "별무리", "별")));
        given(aiTextClient.embed(any(), anyList(), any())).willAnswer(invocation -> {
            clock.advance(Duration.ofMillis(embedMillis));
            return invocation.<List<String>>getArgument(1).stream().map(text -> new float[] {text.length(), 1}).toList();
        });
        // 미리 한 번 써 둔다 — 두 번 돌려주면 남은 횟수가 달라진다.
        aiDailyQuota.reserve(AiFeature.CLUB_RECOMMENDATION, 1L);

        assertThatThrownBy(() -> serviceWithSwitch("true").recommend(WISH))
                .isInstanceOf(ClubRecommendationException.FailedException.class);

        verify(aiTextClient, never()).complete(any(), anyString(), anyString(), any());
        assertThat(aiDailyQuota.reserve(AiFeature.CLUB_RECOMMENDATION, 1L).remaining()).isEqualTo(1);
    }

    @Test
    @DisplayName("권할 동아리가 없으면 남은 시간이 모자라도 빈 결과를 주고 횟수를 한 번만 돌려준다")
    void returnsEmptyWithoutCandidatesEvenWhenTimeIsShort() {
        User student = UserFixture.unique();
        ReflectionTestUtils.setField(student, "id", 1L);
        given(aiTextClient.isEnabled()).willReturn(true);
        given(userRepository.findById(1L)).willReturn(Optional.of(student));
        given(clubRepository.findAllByStatus(ClubStatus.ACTIVE)).willReturn(List.of(ClubProfiles.club(7L, "별무리", "별")));
        given(clubMemberRepository.findClubIdsByUserId(1L)).willReturn(List.of(7L));
        given(aiTextClient.embed(any(), anyList(), any())).willAnswer(invocation -> {
            clock.advance(Duration.ofSeconds(18));
            return invocation.<List<String>>getArgument(1).stream().map(text -> new float[] {text.length(), 1}).toList();
        });
        aiDailyQuota.reserve(AiFeature.CLUB_RECOMMENDATION, 1L);

        ClubRecommendationQuery recommendation = serviceWithSwitch("true").recommend(WISH);

        assertThat(recommendation.recommendations()).isEmpty();
        assertThat(recommendation.remainingToday()).isEqualTo(2);
        verify(aiTextClient, never()).complete(any(), anyString(), anyString(), any());
        assertThat(aiDailyQuota.reserve(AiFeature.CLUB_RECOMMENDATION, 1L).remaining()).isEqualTo(1);
    }

    @ParameterizedTest
    @CsvSource({
            "true, NOT_EXECUTED, 1",
            "true, FAILED, 1",
            "false, NOT_EXECUTED, 1",
            "false, FAILED, 0",
    })
    @DisplayName("후보를 찾다 실패하면 횟수를 한 번 돌려주고, 고르다 실패하면 모델이 실행되지 않은 것이 확실할 때만 돌려준다")
    void refundsOnceOnFailure(boolean isFailedBeforePick, AiCallException.Reason reason, int expectedRemaining) {
        User student = UserFixture.unique();
        ReflectionTestUtils.setField(student, "id", 1L);
        given(aiTextClient.isEnabled()).willReturn(true);
        given(userRepository.findById(1L)).willReturn(Optional.of(student));
        given(clubRepository.findAllByStatus(ClubStatus.ACTIVE)).willReturn(List.of(ClubProfiles.club(7L, "별무리", "별")));
        given(aiTextClient.embed(any(), anyList(), any())).willAnswer(invocation -> {
            if (isFailedBeforePick) {
                throw new AiCallException(reason);
            }
            return invocation.<List<String>>getArgument(1).stream().map(text -> new float[] {text.length(), 1}).toList();
        });
        given(aiTextClient.complete(any(), anyString(), anyString(), any())).willThrow(new AiCallException(reason));
        aiDailyQuota.reserve(AiFeature.CLUB_RECOMMENDATION, 1L);

        assertThatThrownBy(() -> serviceWithSwitch("true").recommend(WISH))
                .isInstanceOf(ClubRecommendationException.class);

        assertThat(aiDailyQuota.reserve(AiFeature.CLUB_RECOMMENDATION, 1L).remaining()).isEqualTo(expectedRemaining);
    }

    @Test
    @DisplayName("고르기 직전에 8초가 남았으면 남은 시간만큼 기다리며 고른다")
    void picksWhenJustEnoughTimeIsLeft() {
        User student = UserFixture.unique();
        ReflectionTestUtils.setField(student, "id", 1L);
        given(aiTextClient.isEnabled()).willReturn(true);
        given(userRepository.findById(1L)).willReturn(Optional.of(student));
        given(clubRepository.findAllByStatus(ClubStatus.ACTIVE)).willReturn(List.of(ClubProfiles.club(7L, "별무리", "별")));
        given(aiTextClient.embed(any(), anyList(), any())).willAnswer(invocation -> {
            clock.advance(Duration.ofMillis(8_500));
            return invocation.<List<String>>getArgument(1).stream().map(text -> new float[] {text.length(), 1}).toList();
        });
        given(aiTextClient.complete(any(), anyString(), anyString(), any())).willReturn("{\"open\":[],\"closed\":[]}");

        serviceWithSwitch("true").recommend(WISH);

        verify(aiTextClient).complete(any(), anyString(), anyString(), eq(Duration.ofSeconds(8)));
    }

    @Test
    @DisplayName("적은 글을 벡터로 바꿀 때 연결 몫 3초를 빼고도 답을 7초까지 기다린다 — 실제 모델은 2초를 자주 넘는다")
    void waitsLongEnoughForWishVector() {
        User student = UserFixture.unique();
        ReflectionTestUtils.setField(student, "id", 1L);
        given(aiTextClient.isEnabled()).willReturn(true);
        given(userRepository.findById(1L)).willReturn(Optional.of(student));
        given(clubRepository.findAllByStatus(ClubStatus.ACTIVE)).willReturn(List.of(ClubProfiles.club(7L, "별무리", "별")));
        given(aiTextClient.embed(any(), anyList(), any())).willAnswer(invocation ->
                invocation.<List<String>>getArgument(1).stream().map(text -> new float[] {text.length(), 1}).toList());
        given(aiTextClient.complete(any(), anyString(), anyString(), any())).willReturn("{\"open\":[],\"closed\":[]}");

        serviceWithSwitch("true").recommend(WISH);

        verify(aiTextClient).embed(AiFeature.CLUB_RECOMMENDATION, List.of("별 보기"), Duration.ofSeconds(10));
    }

    private GeneralClubRecommendationService serviceWithSwitch(String enabled) {
        ObjectMapper objectMapper = new ObjectMapper();
        return new GeneralClubRecommendationService(new AiRecommendationProperties(enabled), aiTextClient, aiDailyQuota,
                new ClubCatalog(clubRepository, aiTextClient, clock), new ClubRecommendationPrompt(objectMapper),
                new ClubRecommendationParser(objectMapper), userRepository, clubRepository,
                clubMemberRepository, mock(RecruitmentRepository.class), mock(ApplicationRepository.class), clock);
    }
}
