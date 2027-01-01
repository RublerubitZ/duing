package com.duing.global.ai;

import lombok.Getter;
import lombok.RequiredArgsConstructor;

/**
 * AI 를 쓰는 기능과 상한. 과금을 막는 것은 결제수단 없는 무료 계정이고, 이 값들은 무료 할당(하루 10,000 뉴런)을 되도록 넘지
 * 않게 하는 보조 방어다 — 그래서 설정이 아니라 코드 상수로 둔다. 실측 최대로 모두 써도 초안 45회 × 28 + 추천 150회 × 40 = 약
 * 7,300 이다. 다만 할당은 오전 9시가 아니라 쓴 지 24시간쯤 지나 다시 차는 것으로 보여(2026-12-23 실측) 이틀 연속 몰리면 넘을 수
 * 있고, 그러면 다시 찰 때까지 두 기능이 함께 멈춘다(과금은 없다).
 */
@Getter
@RequiredArgsConstructor
public enum AiFeature {

    RECRUITMENT_DRAFT("AI 초안", 2048, 3, 45),
    CLUB_RECOMMENDATION("AI 추천", 400, 3, 150);

    /** 로그 머리말. */
    private final String label;
    private final int maxOutputTokens;
    /** 초안은 동아리 하나, 추천은 회원 한 명이 하루에 쓰는 횟수. */
    private final int dailyLimitPerOwner;
    private final int dailyLimitTotal;
}
