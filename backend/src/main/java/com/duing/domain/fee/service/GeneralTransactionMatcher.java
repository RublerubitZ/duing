package com.duing.domain.fee.service;

import com.duing.domain.fee.entity.BankTransaction;
import com.duing.domain.fee.entity.MatchStatus;
import com.duing.domain.fee.exception.BankMatchingException;
import com.duing.domain.fee.repository.FeeBillRepository;
import com.duing.domain.fee.repository.MatchCandidate;
import com.duing.domain.fee.repository.PaymentRepository;
import com.duing.global.time.TimeMapper;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import lombok.RequiredArgsConstructor;
import lombok.extern.slf4j.Slf4j;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/**
 * {@link TransactionMatcher} 기본 구현체.
 *
 * <p>후보 선정({@link #chooseCandidate})은 읽기 전용으로 Tier 를 가른 뒤, 실제 납부 생성·상태 전이는
 * {@link MatchedPaymentService#createMatchedPayment}(거래·청구 비관적 잠금 + 자체 트랜잭션)에 위임한다.
 * 후보 조회와 매칭 적용 사이에 잔액·상태가 변동되는 동시성은 잠금 단계의 예외로 드러나며, 이때는 자동매칭을
 * 포기하고 거래를 PENDING(검토 큐)으로 남긴다(예외를 던지지 않고 false 반환).
 */
@Slf4j
@Service
@RequiredArgsConstructor
@Transactional(readOnly = true)
public class GeneralTransactionMatcher implements TransactionMatcher {

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    private final FeeBillRepository feeBillRepository;
    private final PaymentRepository paymentRepository;
    private final MatchedPaymentService matchedPaymentService;

    // 후보 조회는 트랜잭션 없이(auto-commit) 읽고, 실제 매칭은 createMatchedPayment 가 여는 자체 트랜잭션에 맡긴다.
    // NOT_SUPPORTED 로 명시하지 않으면 클래스 기본 readOnly 트랜잭션이 열리고, 그 안에서 호출된
    // createMatchedPayment(REQUIRED)가 같은 트랜잭션에 참여해 (a) 쓰기가 read-only 로 막히고
    // (b) AFTER_COMMIT 자동확인 알림이 동기화 전체가 끝날 때까지 미뤄진다.
    @Override
    @Transactional(propagation = Propagation.NOT_SUPPORTED)
    public boolean tryAutoMatch(BankTransaction transaction, Long actorId) {
        List<MatchCandidate> candidates = feeBillRepository.findMatchCandidates(
                transaction.getClubId(), transaction.getAmount());
        MatchCandidate chosen = chooseCandidate(transaction, candidates);
        if (chosen == null) {
            return false; // Tier 3: 검토 큐(PENDING 유지)
        }
        try {
            // 자동매칭은 잔액과 정확히 일치하는 경우에만 매칭한다(allowPartial=false) — 부분 납부는 총무 수동 승인 전용.
            matchedPaymentService.createMatchedPayment(
                    transaction.getId(), transaction.getClubId(), chosen.feeBillId(), actorId,
                    MatchStatus.AUTO_MATCHED, true, false);
            return true;
        } catch (BankMatchingException.MatchAmountMismatchException
                 | BankMatchingException.AlreadyMatchedException
                 | BankMatchingException.BillNotMatchableException raceLost) {
            // 동시성: 후보 조회와 잠금 획득 사이에 잔액/상태가 변동되거나 청구가 취소됨 → 자동매칭 포기, 검토 큐로.
            log.debug("자동매칭 동시성 충돌 — 검토 큐로 이전: bankTransactionId={}", transaction.getId());
            return false;
        }
    }

    /**
     * Tier 규칙으로 자동매칭 대상 후보 1건을 고른다. 좁혀지지 않거나 이미 수기로 기록된 입금일 수 있으면 {@code null}(검토 큐).
     *
     * <p>Tier 1(KB 외 은행·입금자명 없음): 후보가 정확히 1건.
     * Tier 2(KB 이고 입금자명이 있음): 이름이 입금자명과 같은 후보가 정확히 1건. 후보가 1건뿐이어도 이름을 확인한다 —
     * 실제 입금자가 수기 납부로 후보에서 빠지고 같은 금액의 다른 회원만 남았을 수 있다.
     */
    private MatchCandidate chooseCandidate(BankTransaction transaction, List<MatchCandidate> candidates) {
        boolean depositorNamed = "KB".equals(transaction.getBankCode())
                && transaction.getCounterparty() != null && !transaction.getCounterparty().isBlank();
        List<MatchCandidate> eligible = depositorNamed
                ? candidates.stream()
                        .filter(candidate -> isDepositor(transaction, candidate.memberName()))
                        .toList()
                : candidates;
        if (eligible.size() != 1 || mayBeRecordedManually(transaction, depositorNamed)) {
            return null; // Tier 3
        }
        return eligible.get(0);
    }

    /** 이 입금을 운영진이 이미 수기로 기록했을 가능성. 입금자명을 알면 같은 이름의 회원이 낸 납부만, 모르면 동아리 전체를 본다. */
    // shortcut: 금액이 같고 입금 뒤에 기록한 납부만 본다 — 한 입금을 나눠 적었거나 입금 전에 적은 기록은 못 잡는다. 그런 오매칭이 나오면 넓힌다.
    private boolean mayBeRecordedManually(BankTransaction transaction, boolean depositorNamed) {
        // created_at 은 JVM 존 벽시계라 경계도 같은 존으로 옮긴다.
        LocalDateTime recordedFrom = TimeMapper.seoulToSystemWallClock(
                LocalDateTime.ofInstant(transaction.getTransactionAt(), SEOUL));
        List<String> payerNames = paymentRepository.findManualPayerNames(
                transaction.getClubId(), transaction.getAmount(), recordedFrom);
        return depositorNamed
                ? payerNames.stream().anyMatch(payerName -> isDepositor(transaction, payerName))
                : !payerNames.isEmpty();
    }

    private static boolean isDepositor(BankTransaction transaction, String memberName) {
        return normalize(memberName).equals(normalize(transaction.getCounterparty()));
    }

    private static String normalize(String value) {
        return value == null ? "" : value.replaceAll("\\s", "");
    }
}
