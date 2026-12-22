package com.duing.domain.fee.service;

import com.duing.domain.fee.entity.BankTransaction;

/**
 * PENDING 입금 거래에 자동매칭을 시도하는 매칭 결정 엔진(BE-5b).
 *
 * <p>Tier 1(KB 외 은행·입금자명 없음): 이름을 대조하지 않고 잔액==입금액 후보가 정확히 1건이면 자동매칭한다.
 * Tier 2(KB 이고 입금자명이 있음): 잔액==입금액 후보 중 회원 이름이 입금자명과 같은 후보가 정확히 1건이면 자동매칭한다.
 * 고른 뒤에도 이 입금을 운영진이 이미 수기 납부로 기록했을 가능성이 있으면 자동매칭하지 않는다.
 * 자동매칭하지 않은 입금은 PENDING 으로 남겨 검토 큐(BE-6)로 보낸다.
 */
public interface TransactionMatcher {

    /** PENDING 입금 거래에 자동매칭을 시도. 성공 시 true(납부 생성), 실패 시 false(검토 큐). */
    boolean tryAutoMatch(BankTransaction transaction, Long actorId);
}
