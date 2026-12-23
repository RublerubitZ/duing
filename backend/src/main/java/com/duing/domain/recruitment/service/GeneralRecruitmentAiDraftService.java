package com.duing.domain.recruitment.service;

import com.duing.domain.club.entity.Club;
import com.duing.domain.club.exception.ClubException;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.service.ClubAuthService;
import com.duing.domain.recruitment.entity.TargetRole;
import com.duing.domain.recruitment.exception.AiDraftException;
import com.duing.domain.recruitment.exception.RecruitmentException;
import com.duing.domain.recruitment.service.dto.command.CreateRecruitmentAiDraftCommand;
import com.duing.domain.recruitment.service.dto.query.RecruitmentAiDraftQuery;
import com.duing.global.ai.AiCallException;
import com.duing.global.ai.AiDailyQuota;
import com.duing.global.ai.AiFeature;
import com.duing.global.ai.AiTextClient;
import java.time.Duration;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;

/**
 * AI 모집 초안. <b>클래스에 {@code @Transactional} 을 붙이지 않는다</b> — 모델 호출이 최대 25초라 트랜잭션 안에서 부르면
 * DB 연결(풀 10)을 그동안 쥔다. 권한 확인과 동아리 조회는 각자의 트랜잭션에서 끝난다(은행 거래 동기화 서비스와 같은 방식).
 */
@Service
@RequiredArgsConstructor
public class GeneralRecruitmentAiDraftService implements RecruitmentAiDraftService {

    // 연결 3초 + 응답 25초. 화면은 35초까지 기다린다(REQUEST_TIMEOUT_MS.aiDraft).
    private static final Duration CALL_TIMEOUT = Duration.ofSeconds(28);

    private final AiTextClient aiTextClient;
    private final AiDailyQuota aiDailyQuota;
    private final ClubAuthService clubAuthService;
    private final ClubRepository clubRepository;
    private final RecruitmentAiDraftPrompt recruitmentAiDraftPrompt;
    private final RecruitmentAiDraftParser recruitmentAiDraftParser;

    @Override
    public RecruitmentAiDraftQuery create(CreateRecruitmentAiDraftCommand createCommand) {
        // 횟수 예약보다 먼저 거절할 것을 모두 거절한다 — 거절된 요청이 하루 몫을 쓰지 않게.
        if (!aiTextClient.isEnabled()) {
            throw new AiDraftException.DisabledException();
        }
        ClubMember requester = clubAuthService.requireManager(createCommand.requesterId(), createCommand.clubId());
        // 모집 생성과 같은 조건 — 만들 수 없는 모집의 초안에 횟수를 쓰지 않는다.
        if (createCommand.targetRole() == TargetRole.OFFICER && requester.getRole() != ClubMemberRole.LEADER) {
            throw new RecruitmentException.OfficerTargetRequiresLeaderException();
        }
        Club club = clubRepository.findById(createCommand.clubId())
                .orElseThrow(ClubException.ClubNotFoundException::new);
        String userMessage = recruitmentAiDraftPrompt.userMessage(club, createCommand);

        String modelOutput;
        try {
            modelOutput = completeWithinQuota(createCommand.clubId(), userMessage);
        } catch (AiCallException callFailure) {
            throw AiDraftException.from(callFailure);
        }
        return recruitmentAiDraftParser.parse(modelOutput);
    }

    private String completeWithinQuota(Long clubId, String userMessage) {
        AiDailyQuota.Reservation reservation = aiDailyQuota.reserve(AiFeature.RECRUITMENT_DRAFT, clubId);
        try {
            return aiTextClient.complete(
                    AiFeature.RECRUITMENT_DRAFT, RecruitmentAiDraftPrompt.SYSTEM, userMessage, CALL_TIMEOUT);
        } catch (AiCallException callFailure) {
            if (callFailure.isRefundable()) {
                aiDailyQuota.release(reservation);
            }
            throw callFailure;
        }
    }
}
