package com.duing.domain.fee.controller.dto.response;

import com.duing.domain.fee.repository.MatchCandidate;
import java.time.LocalDate;

/** 검토 큐의 PENDING 입금에 동봉되는 매칭 후보 청구 1건. */
public record MatchCandidateResponse(
        Long feeBillId,
        Long userId,
        String memberName,
        // 후보가 나간 부원(계정 유지)일 때만 채운다. 현재 부원이면 null 이고 memberName 이 채워진다.
        String formerMemberName,
        String billingPeriod,
        LocalDate dueDate,
        long remaining
) {
    public static MatchCandidateResponse from(MatchCandidate candidate) {
        return new MatchCandidateResponse(
                candidate.feeBillId(),
                candidate.userId(),
                candidate.memberName(),
                candidate.formerMemberName(),
                candidate.billingPeriod(),
                candidate.dueDate(),
                candidate.remaining());
    }
}
