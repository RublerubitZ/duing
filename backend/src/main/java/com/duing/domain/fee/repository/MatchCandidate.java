package com.duing.domain.fee.repository;

import java.time.LocalDate;

/**
 * 입금액과 잔액이 정확히 일치하는 미납 청구 후보 1건.
 * 매칭 결정 로직(BE-5b)이 자동/수동 매칭 대상을 고를 때 쓰는 읽기 전용 투영이다.
 * memberName 은 자동매칭이 입금자명과 대조하므로 현재 부원만 채운다. 나간 부원(계정 유지)의 이름은 표시용 formerMemberName 에 둔다.
 */
public record MatchCandidate(
        Long feeBillId,
        Long userId,
        String memberName,
        String formerMemberName,
        String billingPeriod,
        LocalDate dueDate,
        long remaining
) {}
