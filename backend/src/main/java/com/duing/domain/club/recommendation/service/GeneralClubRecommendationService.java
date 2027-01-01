package com.duing.domain.club.recommendation.service;

import com.duing.domain.application.repository.ApplicationRepository;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.recommendation.exception.ClubRecommendationException;
import com.duing.domain.club.recommendation.service.ClubRecommendationParser.Pick;
import com.duing.domain.club.recommendation.service.dto.command.ClubInterest;
import com.duing.domain.club.recommendation.service.dto.command.CreateClubRecommendationCommand;
import com.duing.domain.club.recommendation.service.dto.command.CreateClubRecommendationCommand.Choices;
import com.duing.domain.club.recommendation.service.dto.query.ClubRecommendationQuery;
import com.duing.domain.club.recommendation.service.dto.query.ClubRecommendationQuery.RecommendedClub;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.club.service.dto.query.ClubSummaryQuery;
import com.duing.domain.club.service.dto.query.ClubSummaryQuery.ActiveRecruitmentSummary;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.recruitment.entity.RecruitmentDisplayStatus;
import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.repository.RecruitmentRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.exception.UserException;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.ai.AiCallException;
import com.duing.global.ai.AiDailyQuota;
import com.duing.global.ai.AiFeature;
import com.duing.global.ai.AiRecommendationProperties;
import com.duing.global.ai.AiTextClient;
import java.time.Clock;
import java.time.Duration;
import java.time.LocalDate;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.function.Function;
import java.util.stream.Collectors;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * AI 동아리 추천. <b>클래스에 {@code @Transactional} 을 붙이지 않는다</b> — 모델 호출이 길면 20초를 넘어, 트랜잭션 안에서 부르면
 * DB 연결(풀 10)을 그동안 쥔다. 조회는 각자의 트랜잭션에서 끝난다(모집 초안과 같은 방식).
 */
@Service
@RequiredArgsConstructor
public class GeneralClubRecommendationService implements ClubRecommendationService {

    // 화면은 30초까지 기다린다(REQUEST_TIMEOUT_MS.aiRecommendation).
    private static final Duration REQUEST_TIMEOUT = Duration.ofSeconds(25);
    // 연결 몫 3초를 빼면 답을 7초 기다린다. 실제 모델은 보통 1~2초, 30번 중 3번은 2초를 넘겼다(2026-12-24 실측).
    private static final Duration WISH_VECTOR_TIMEOUT = Duration.ofSeconds(10);
    // 고르기는 보통 2~6초 걸린다. 연결 몫 3초를 뺀 대기가 5초도 안 되면, 시간 초과로 하루 횟수만 쓰기 전에 그만둔다.
    private static final Duration SHORTEST_PICK = Duration.ofSeconds(8);
    private static final Set<RecruitmentDisplayStatus> OPEN_STATUSES =
            Set.of(RecruitmentDisplayStatus.OPEN, RecruitmentDisplayStatus.ALWAYS_OPEN);

    private final AiRecommendationProperties aiRecommendationProperties;
    private final AiTextClient aiTextClient;
    private final AiDailyQuota aiDailyQuota;
    private final ClubCatalog clubCatalog;
    private final ClubRecommendationPrompt clubRecommendationPrompt;
    private final ClubRecommendationParser clubRecommendationParser;
    private final UserRepository userRepository;
    private final ClubRepository clubRepository;
    private final ClubMemberRepository clubMemberRepository;
    private final RecruitmentRepository recruitmentRepository;
    private final ApplicationRepository applicationRepository;
    private final Clock clock;

    @Override
    public ClubRecommendationQuery recommend(CreateClubRecommendationCommand createCommand) {
        // 횟수 예약보다 먼저 거절할 것을 모두 거절한다 — 거절된 요청이 하루 몫을 쓰지 않게.
        if (!aiRecommendationProperties.isOn() || !aiTextClient.isEnabled()) {
            throw new ClubRecommendationException.DisabledException();
        }
        CallDeadline deadline = CallDeadline.after(clock, REQUEST_TIMEOUT);
        String sentence = createCommand.choices() == null
                ? ClubRecommendationPrompt.sentenceOf(createCommand.wish())
                : ClubRecommendationPrompt.sentenceOf(createCommand.choices());
        User student = userRepository.findById(createCommand.requesterId())
                .orElseThrow(UserException.UserNotFoundException::new);
        try {
            return recommendWithinQuota(student, createCommand.choices(), sentence, deadline);
        } catch (AiCallException callFailure) {
            throw ClubRecommendationException.from(callFailure);
        }
    }

    private ClubRecommendationQuery recommendWithinQuota(User student, Choices choices, String sentence,
                                                         CallDeadline deadline) {
        AiDailyQuota.Reservation reservation = aiDailyQuota.reserve(AiFeature.CLUB_RECOMMENDATION, student.getId());
        ClubCandidates candidates;
        Duration pickTimeout;
        try {
            candidates = findCandidates(student, choices, sentence, deadline);
            pickTimeout = deadline.remainingUpTo(REQUEST_TIMEOUT, SHORTEST_PICK);
        } catch (RuntimeException failureBeforePick) {
            aiDailyQuota.release(reservation);
            throw failureBeforePick;
        }
        if (candidates.open().isEmpty() && candidates.closed().isEmpty()) {
            aiDailyQuota.release(reservation);
            return new ClubRecommendationQuery(List.of(), reservation.remaining() + 1);
        }
        String modelOutput;
        try {
            modelOutput = aiTextClient.complete(AiFeature.CLUB_RECOMMENDATION, ClubRecommendationPrompt.SYSTEM,
                    clubRecommendationPrompt.userMessage(sentence, candidates), pickTimeout);
        } catch (AiCallException callFailure) {
            if (callFailure.isRefundable()) {
                aiDailyQuota.release(reservation);
            }
            throw callFailure;
        }
        List<Pick> picks = clubRecommendationParser.parse(modelOutput, candidates);
        return new ClubRecommendationQuery(withCurrentSummaries(picks), reservation.remaining());
    }

    private ClubCandidates findCandidates(User student, Choices choices, String sentence, CallDeadline deadline) {
        ClubCatalog.Snapshot catalog = clubCatalog.get(deadline);
        Map<Long, ActiveRecruitmentSummary> recruitmentByClubId = findMemberRecruitments(
                catalog.clubs().stream().map(ClubProfile::clubId).toList());
        Map<Long, Long> openRecruitmentIdByClubId = recruitmentByClubId.entrySet().stream()
                .filter(entry -> OPEN_STATUSES.contains(entry.getValue().displayStatus()))
                .collect(Collectors.toMap(Map.Entry::getKey, entry -> entry.getValue().recruitmentId()));
        // 이미 속했거나 지원서를 낸 곳은 다시 권하지 않는다.
        Set<Long> knownClubIds = new HashSet<>(clubMemberRepository.findClubIdsByUserId(student.getId()));
        if (!openRecruitmentIdByClubId.isEmpty()) {
            Set<Long> appliedRecruitmentIds = applicationRepository.findRecruitmentIdsByUserIdAndRecruitmentIdIn(
                    student.getId(), openRecruitmentIdByClubId.values());
            openRecruitmentIdByClubId.forEach((clubId, recruitmentId) -> {
                if (appliedRecruitmentIds.contains(recruitmentId)) {
                    knownClubIds.add(clubId);
                }
            });
        }
        Set<ClubCategory> excludedCategories = excludedCategoriesOf(choices);
        List<ClubProfile> eligibleClubs = catalog.clubs().stream()
                .filter(club -> !knownClubIds.contains(club.clubId()))
                .filter(club -> !excludedCategories.contains(club.category()))
                .filter(club -> ClubEligibility.isAllowed(club, student.getCollege(), student.getMajor()))
                .toList();
        if (eligibleClubs.isEmpty()) {
            return new ClubCandidates(List.of(), List.of());
        }
        List<float[]> wishVectors = choices == null
                ? List.of(catalog.centered(aiTextClient.embed(AiFeature.CLUB_RECOMMENDATION, List.of(sentence),
                        deadline.remainingUpTo(WISH_VECTOR_TIMEOUT)).getFirst()))
                : choices.interests().stream().map(catalog.vectorByInterest()::get).toList();
        return ClubCandidates.of(
                eligibleClubs, openRecruitmentIdByClubId.keySet(), wishVectors, catalog.vectorByClubId());
    }

    /** 종교는 카드에 없다 — 고르는 순간 믿음이 드러난다. 종교를 적은 글도 받지 않고, 화면이 탐색의 종교 분류로 안내한다. */
    private static Set<ClubCategory> excludedCategoriesOf(Choices choices) {
        Set<ClubCategory> excludedCategories = new HashSet<>();
        if (choices != null) {
            excludedCategories.add(ClubCategory.RELIGION);
            if (choices.avoids().contains(ClubInterest.SPORTS)) {
                excludedCategories.add(ClubCategory.SPORTS);
            }
            if (choices.avoids().contains(ClubInterest.VOLUNTEER)) {
                excludedCategories.add(ClubCategory.VOLUNTEER);
            }
        }
        return excludedCategories;
    }

    /** 고르는 동안 바뀐 상태를 응답에 담는다 — 비활성이 된 곳은 빼고 모집 상태도 지금 값으로 다시 정한다. */
    private List<RecommendedClub> withCurrentSummaries(List<Pick> picks) {
        List<Long> clubIds = picks.stream().map(Pick::clubId).toList();
        Map<Long, ClubSummaryQuery> summaryByClubId = clubRepository.findActiveSummariesByIds(clubIds).stream()
                .collect(Collectors.toMap(ClubSummaryQuery::id, Function.identity()));
        Map<Long, ActiveRecruitmentSummary> recruitmentByClubId = findMemberRecruitments(clubIds);
        return picks.stream()
                .filter(pick -> summaryByClubId.containsKey(pick.clubId()))
                .map(pick -> new RecommendedClub(summaryByClubId.get(pick.clubId())
                        .withActiveRecruitment(recruitmentByClubId.get(pick.clubId())), pick.quote()))
                .toList();
    }

    /** 운영진만 뽑는 모집은 없는 것으로 본다 — 그 동아리 부원만 지원할 수 있는데 부원은 추천에서 빠진다. */
    private Map<Long, ActiveRecruitmentSummary> findMemberRecruitments(List<Long> clubIds) {
        LocalDate today = LocalDate.now(clock);
        Map<Long, ActiveRecruitmentSummary> recruitmentByClubId = new HashMap<>();
        recruitmentRepository.findRepresentativeByClubIds(clubIds, today).forEach((clubId, recruitment) -> {
            if (recruitment.targetRole() != TargetRole.OFFICER) {
                recruitmentByClubId.put(clubId, ActiveRecruitmentSummary.of(recruitment, today));
            }
        });
        return recruitmentByClubId;
    }
}
