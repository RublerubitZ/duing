package com.duing.domain.fee.service;

import com.duing.domain.cashbook.service.CashbookService;
import com.duing.domain.clubmember.service.ClubAuthService;
import com.duing.domain.fee.entity.BankMatchingSetting;
import com.duing.domain.fee.entity.BankTransaction;
import com.duing.domain.fee.entity.FeeAccount;
import com.duing.domain.fee.exception.BankMatchingException;
import com.duing.domain.fee.repository.BankMatchingSettingRepository;
import com.duing.domain.fee.repository.BankTransactionRepository;
import com.duing.domain.fee.repository.FeeAccountRepository;
import com.duing.domain.fee.service.dto.command.SyncTransactionsCommand;
import com.duing.domain.fee.service.dto.query.SyncResult;
import com.duing.domain.fee.support.BankCodeMapper;
import com.duing.domain.fee.support.TransactionHasher;
import com.duing.global.bank.BankApiClient;
import com.duing.global.bank.dto.BankTransactionData;
import com.duing.global.bank.dto.TransactionLookupCommand;
import com.duing.global.bank.dto.TransactionLookupResult;
import com.duing.global.crypto.FeeAccountCipher;
import com.duing.global.exception.PostgresConstraintViolations;
import java.time.Clock;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.util.ArrayList;
import java.util.List;
import java.util.regex.Pattern;
import lombok.extern.slf4j.Slf4j;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.stereotype.Service;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * {@link BankTransactionSyncService} 기본 구현체.
 *
 * <p><b>인증정보 비저장 원칙</b>: {@link SyncTransactionsCommand} 의 {@code accountPassword}·
 * {@code residentNumber} 는 BANK API 거래 조회 호출에만 사용하고, DB·캐시·로그·이벤트·raw_payload
 * 어디에도 저장하거나 출력하지 않는다. 호출 직후 별도 참조 없이 메서드 스코프 종료로 폐기된다.
 */
@Slf4j
@Service
public class GeneralBankTransactionSyncService implements BankTransactionSyncService {

    /**
     * 첫 동기화의 조회 기간이자, 매 동기화가 다시 훑는 최소 기간·자동매칭 범위(오늘 기준 N 일 전).
     * 마지막 거래일은 동아리 단위라 계좌를 바꾼 직후엔 옛 계좌의 날짜다 — 이 기간을 늘 다시 봐야 새 계좌의 앞선 입금이 빠지지 않는다.
     */
    private static final int LOOKBACK_DAYS = 14;

    // shortcut: 한 번에 오늘 포함 31일까지만 조회한다 — 근거는 제공사 문서의 요청 예시(20260101~20260131)뿐이고 은행별 최대 조회 기간은
    // 확인하지 못했다(넘기면 은행이 거절해 그 동아리 동기화가 매번 실패한다). 제공사 확인이나 운영 실측으로 더 긴 기간이 되면 올린다.
    private static final int MAX_LOOKBACK_DAYS = 30;

    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    /** bank_transaction.counterparty 컬럼 길이(V63) — 장부 설명(cashbook_entry.description)도 같은 길이다. */
    private static final int COUNTERPARTY_MAX_LENGTH = 100;

    /** JSON 문자열 속 NUL 이스케이프. 앞의 역슬래시가 짝수 개일 때만 NUL 이다 — 홀수 개면 역슬래시로 시작하는 평범한 글자다. */
    private static final Pattern JSON_NUL_ESCAPE = Pattern.compile("(?<!\\\\)((?:\\\\\\\\)*)\\\\u0000");

    private final ClubAuthService clubAuthService;
    private final BankMatchingAdminService bankMatchingAdminService;
    private final FeeAccountRepository feeAccountRepository;
    private final FeeAccountCipher feeAccountCipher;
    private final BankCodeMapper bankCodeMapper;
    private final BankApiClient bankApiClient;
    private final TransactionHasher transactionHasher;
    private final BankTransactionRepository bankTransactionRepository;
    /** 마지막 동기화 시각을 읽어 못 본 기간을 정하고, 끝까지 읽은 동기화를 자동매칭까지 끝난 뒤 짧은 트랜잭션으로 기록한다. */
    private final BankMatchingSettingRepository bankMatchingSettingRepository;
    private final TransactionMatcher transactionMatcher;
    private final Clock clock;
    /** 외부 BANK 호출은 트랜잭션 밖에서 끝내고, 적재 단계만 이 템플릿으로 짧게 트랜잭션을 연다. */
    private final TransactionTemplate transactionTemplate;
    /** 신규 적재된 BANK 거래를 회계 장부(cashbook_entry)에 멱등 생성한다(타 도메인은 서비스 인터페이스로만 교차). */
    private final CashbookService cashbookService;

    public GeneralBankTransactionSyncService(
            ClubAuthService clubAuthService,
            BankMatchingAdminService bankMatchingAdminService,
            FeeAccountRepository feeAccountRepository,
            FeeAccountCipher feeAccountCipher,
            BankCodeMapper bankCodeMapper,
            BankApiClient bankApiClient,
            TransactionHasher transactionHasher,
            BankTransactionRepository bankTransactionRepository,
            BankMatchingSettingRepository bankMatchingSettingRepository,
            TransactionMatcher transactionMatcher,
            Clock clock,
            PlatformTransactionManager platformTransactionManager,
            CashbookService cashbookService) {
        this.clubAuthService = clubAuthService;
        this.bankMatchingAdminService = bankMatchingAdminService;
        this.feeAccountRepository = feeAccountRepository;
        this.feeAccountCipher = feeAccountCipher;
        this.bankCodeMapper = bankCodeMapper;
        this.bankApiClient = bankApiClient;
        this.transactionHasher = transactionHasher;
        this.bankTransactionRepository = bankTransactionRepository;
        this.bankMatchingSettingRepository = bankMatchingSettingRepository;
        this.transactionMatcher = transactionMatcher;
        this.clock = clock;
        this.transactionTemplate = new TransactionTemplate(platformTransactionManager);
        this.cashbookService = cashbookService;
    }

    /**
     * 외부 BANK API 호출을 DB 트랜잭션 밖에서 수행하는 fetch-then-persist 구조다.
     *
     * <p>권한·사용가능 검증, 계좌 복호화, 시작일 계산, 외부 거래 조회까지는 쓰기 트랜잭션을 잡지 않고
     * (조회는 독립 auto-commit 으로 충분) 진행한다. 이렇게 해야 응답이 느리거나 멈춘 BANK API 가
     * 고정 크기 커넥션 풀의 슬롯을 점유해 무관한 요청까지 막는 일을 방지할 수 있다. 적재(native insert)는
     * 활성 트랜잭션을 요구하므로, 외부 조회 결과를 받은 뒤에만 {@link TransactionTemplate} 로
     * 짧은 트랜잭션을 열어 처리한다.
     *
     * <p>은행 응답을 끝까지 읽었으면({@link TransactionLookupResult#fullyRead()}) 적재·자동매칭까지 끝나 응답을 만들 수 있게 된 뒤,
     * 은행 호출 전에 잡은 시각을 별도의 짧은 트랜잭션에서 마지막 동기화 시각으로 기록한다. 그 전에 예외로 끝난 동기화는 기록하지 않고,
     * 기록만 실패하면 경고 로그를 남기고 응답은 그대로 돌려준다. 다음 동기화는 그 날짜까지를 확인한 기간으로 보고 못 본 기간을 다시
     * 알리지 않을 뿐, 조회 시작일은 저장된 마지막 거래로 정한다({@link #resolveWindow}).
     */
    @Override
    public SyncResult sync(SyncTransactionsCommand command) {
        clubAuthService.requireManager(command.actorId(), command.clubId());      // 권한: 운영진(LEADER/OFFICER)
        bankMatchingAdminService.requireActiveUsable(command.clubId());           // 사용 가능(active && api_registered) 검증
        FeeAccount account = feeAccountRepository.findByClubId(command.clubId())
                .orElseThrow(BankMatchingException.FeeAccountRequiredException::new);
        String bankCode = bankCodeMapper.toApiCode(account.getBank());
        // 복호화 실패(키 회전·AAD 불일치·암호문 손상)는 불투명한 500 대신 처리 불가(422)로 닫는다 — setActive 와 동일 정책.
        // 암호·평문·인증정보 등 어떤 세부정보도 메시지에 싣지 않는다.
        String accountNumber;
        try {
            accountNumber = feeAccountCipher.decrypt(account.getAccountNumber(), command.clubId());
        } catch (RuntimeException decryptFailure) {
            throw new BankMatchingException.AccountDecryptFailedException();
        }

        // 은행 호출 전의 한 순간에서 '오늘'과 기록할 동기화 시각을 함께 뽑는다.
        Instant syncStartedAt = clock.instant();
        LocalDate today = syncStartedAt.atZone(SEOUL).toLocalDate();
        Instant latestStoredAt = bankTransactionRepository.findLatestTransactionAt(command.clubId()).orElse(null);
        // BANK API 조회일은 KST 날짜라 마지막 거래와 마지막 동기화도 KST 달력으로 환산한다.
        LocalDate latestTransactionDate = latestStoredAt == null ? null : latestStoredAt.atZone(SEOUL).toLocalDate();
        LocalDate lastSyncedDate = bankMatchingSettingRepository.findByClubId(command.clubId())
                .map(BankMatchingSetting::getLastSyncedAt)
                .map(lastSyncedAt -> lastSyncedAt.atZone(SEOUL).toLocalDate())
                .orElse(null);
        SyncWindow window = resolveWindow(today, latestTransactionDate, lastSyncedDate);

        // 민감 인증정보(계좌 비번·주민번호 앞 6자리)는 오직 이 BANK API 호출에만 전달한다.
        // 이후 어떤 변수에도 보관하지 않으며, 적재·로깅·예외에 절대 싣지 않는다.
        // DB 커넥션을 잡지 않은 상태에서 호출해, 느린 BANK API 가 풀 슬롯을 점유하지 않게 한다.
        TransactionLookupResult lookupResult = bankApiClient.getTransactions(
                new TransactionLookupCommand(
                        bankCode, accountNumber,
                        command.accountPassword(), command.residentNumber(),
                        window.startDate(), today));
        List<BankTransactionData> fetchedTransactions = lookupResult.transactions();

        // 외부 조회가 끝난 뒤에만 짧은 쓰기 트랜잭션을 열어 적재한다(native insert 는 활성 트랜잭션 필요).
        PersistResult persistResult = transactionTemplate.execute(
                status -> persist(command.clubId(), bankCode, fetchedTransactions));
        if (window.missedFrom() != null) {
            // 못 본 기간은 이 응답으로만 전달된다 — 적재가 커밋된 뒤 자동매칭 실패 등으로 응답이 닿지 못해도 서버에 흔적을 남긴다. 날짜만 싣는다.
            log.info("은행 거래 동기화 — 조회 상한 밖 못 본 기간: clubId={}, missedFrom={}, missedTo={}",
                    command.clubId(), window.missedFrom(), window.missedTo());
        }
        // execute 는 rollback-only 등에서 null 을 반환할 수 있다(@Nullable). 적재 결과가 없으면 매칭 없이 조회 건수만 보고한다.
        if (persistResult == null) {
            return new SyncResult(fetchedTransactions.size(), 0, 0, 0, window.missedFrom(), window.missedTo());
        }

        // 적재 트랜잭션이 커밋된 뒤에야 매칭을 시도한다. 각 tryAutoMatch 는 거래·청구를 비관적 잠금하고
        // 자체 트랜잭션으로 납부를 생성하며, 자동확인 알림(AFTER_COMMIT)도 매칭별로 개별 발화한다.
        // 매칭 루프는 적재 템플릿 밖에 둬야 한다 — 같은 트랜잭션이면 AFTER_COMMIT 알림이 동기화 종료까지 미뤄진다.
        // 쉰 기간에서 되살린 입금(최근 LOOKBACK_DAYS 일보다 앞)은 자동매칭하지 않고 검토 대기로 둔다 — 그동안 운영진이 수기로
        // 처리했을 수 있는데 Tier 1 은 금액만 봐 같은 금액의 다른 회원 청구에 붙을 수 있다.
        // 직전 마지막 거래보다 늦지 않은 새 입금(같은 시각 포함)은 해시가 바뀐 기존 입금의 사본이거나 늦게 반영된 입금이라 검토 대기로 둔다.
        Instant autoMatchFrom = today.minusDays(LOOKBACK_DAYS).atStartOfDay(SEOUL).toInstant();
        List<BankTransaction> newDeposits = persistResult.newDeposits();
        int autoMatched = 0;
        for (BankTransaction deposit : newDeposits) {
            if (!deposit.getTransactionAt().isBefore(autoMatchFrom)
                    && (latestStoredAt == null || deposit.getTransactionAt().isAfter(latestStoredAt))
                    && transactionMatcher.tryAutoMatch(deposit, command.actorId())) {
                autoMatched++;
            }
        }
        if (lookupResult.fullyRead()) {
            // 끝까지 읽고 적재·자동매칭까지 마쳐 응답을 만들 수 있게 된 동기화만 '확인한 기간'으로 기억한다(못 본 기간 안내에만 쓴다).
            // 적재·자동매칭은 이미 커밋됐으니 기록 실패로 응답을 막지 않는다 — 500 이면 다시 눌러 제공사의 같은 계좌 5분 1회 제한에 걸린다.
            try {
                transactionTemplate.executeWithoutResult(
                        status -> bankMatchingSettingRepository.recordLastSyncedAt(command.clubId(), syncStartedAt));
            } catch (RuntimeException recordFailure) {
                log.warn("은행 거래 동기화 — 마지막 동기화 시각 기록 실패, 다음 동기화에서 못 본 기간 안내가 한 번 더 나올 수 있다: clubId={}",
                        command.clubId(), recordFailure);
            }
        }
        return new SyncResult(
                fetchedTransactions.size(), persistResult.newlyStored(),
                autoMatched, newDeposits.size() - autoMatched,
                window.missedFrom(), window.missedTo());
    }

    private PersistResult persist(Long clubId, String bankCode, List<BankTransactionData> fetchedTransactions) {
        List<String> insertedHashes = new ArrayList<>();
        for (BankTransactionData transaction : fetchedTransactions) {
            String transactionHash = transactionHasher.hash(clubId, bankCode, transaction);
            boolean isDeposit = transaction.isDeposit();
            String transactionType = isDeposit ? "DEPOSIT" : "WITHDRAWAL";
            String matchStatus = isDeposit ? "PENDING" : "IGNORED";
            // BANK API 페이로드의 거래 시각은 KST 벽시계다(BankTransactionData 계약). 해시는 그 벽시계
            // 문자열 그대로 계산하고(멱등성 계약), 저장만 여기서 절대시각으로 변환한다.
            // 거래 상대·원본도 같다 — 해시는 받은 그대로, 저장만 컬럼이 받는 값으로 맞춘다.
            int inserted;
            try {
                inserted = bankTransactionRepository.insertIgnoringConflict(
                        clubId, bankCode, transaction.transactionAt().atZone(SEOUL).toInstant(),
                        transaction.amount(), transaction.balance(), toStorableCounterparty(transaction.counterparty()),
                        transactionType, matchStatus, null, transactionHash,
                        toStorableRawJson(transaction.rawJson()));   // raw_payload 는 BANK API 응답 거래만 — 인증정보는 절대 들어가지 않는다
            } catch (DataIntegrityViolationException storeFailure) {
                String dataExceptionSqlState = PostgresConstraintViolations.dataExceptionSqlState(storeFailure);
                if (dataExceptionSqlState == null) {
                    throw storeFailure;
                }
                // 예외 메시지에는 거래 내용이 실릴 수 있어 넘기지 않는다 — 어느 거래인지 찾을 만큼만 남긴다.
                log.error("은행 거래 동기화 — 저장할 수 없는 거래: clubId={}, transactionAt={}, sqlState={}",
                        clubId, transaction.transactionAt(), dataExceptionSqlState);
                throw new BankMatchingException.TransactionNotStorableException();
            }
            if (inserted == 1) {
                insertedHashes.add(transactionHash);
            }
        }

        // 신규 적재된 BANK 거래(입금/출금 모두)를 회계 장부에 멱등 생성한다(같은 적재 트랜잭션 내 원자적).
        if (!insertedHashes.isEmpty()) {
            cashbookService.generateFromBankTransactions(insertedHashes);
        }

        // 매칭은 트랜잭션 밖에서 수행하므로, 이번에 신규 적재된 PENDING 입금 엔티티(=매칭 후보)를 그대로 넘긴다.
        List<BankTransaction> newDeposits = findNewlyStoredDeposits(insertedHashes);
        return new PersistResult(insertedHashes.size(), newDeposits);
    }

    private static String toStorableCounterparty(String counterparty) {
        if (counterparty == null) {
            return null;
        }
        String withoutNul = counterparty.replace("\0", "");
        // 컬럼은 글자(코드 포인트) 수로 센다 — length() 로 자르면 이모지가 반쪽으로 잘릴 수 있다.
        return withoutNul.codePointCount(0, withoutNul.length()) <= COUNTERPARTY_MAX_LENGTH
                ? withoutNul
                : withoutNul.substring(0, withoutNul.offsetByCodePoints(0, COUNTERPARTY_MAX_LENGTH));
    }

    /** jsonb 는 NUL 이스케이프를 거부한다. */
    private static String toStorableRawJson(String rawJson) {
        return JSON_NUL_ESCAPE.matcher(rawJson).replaceAll("$1");
    }

    private List<BankTransaction> findNewlyStoredDeposits(List<String> insertedHashes) {
        if (insertedHashes.isEmpty()) {
            return List.of();
        }
        return bankTransactionRepository.findByTransactionHashIn(insertedHashes).stream()
                .filter(BankTransaction::isPending)
                .filter(BankTransaction::isDeposit)
                .toList();
    }

    /** 적재 트랜잭션 산출물. 신규 적재 건수와, 트랜잭션 밖에서 매칭할 신규 PENDING 입금 거래들을 함께 전달한다. */
    private record PersistResult(int newlyStored, List<BankTransaction> newDeposits) {}

    /** 조회 시작일과, 상한에 잘려 이번에 조회하지 못한 기간(잘리지 않았으면 둘 다 null). 날짜는 모두 KST. */
    record SyncWindow(LocalDate startDate, LocalDate missedFrom, LocalDate missedTo) {}

    /**
     * 조회 기간을 정한다. 마지막 적재 거래 전날(경계 거래 누락 방지)과 오늘 − {@code LOOKBACK_DAYS} 가운데 이른 날부터 조회하되
     * 오늘 − {@code MAX_LOOKBACK_DAYS} 보다 앞으로는 가지 않는다. 마지막 거래일까지 잘리면, 마지막 거래일과 마지막 동기화일(은행 응답을
     * 끝까지 읽고 적재·자동매칭까지 마친 동기화가 시작된 KST 날짜) 가운데 늦은 날이 아직 조회 시작보다 앞일 때만 그날부터 조회 시작
     * 전날까지를 함께 돌려준다 — 앞선 동기화가 이미 알린 기간을 되풀이해 알리지 않는다.
     * 마지막 동기화일은 조회 시작에 쓰지 않는다 — 은행이 성공이라며 비었거나 잘린 목록을 줬어도 다음 동기화가 저장된 마지막 거래부터 다시 받는다.
     * 경계용 전날 하루만 잘리는 것은 알리지 않는다 — 이전 동기화가 이미 본 날이라, 알리면 월 1회 같은 날 동기화마다 거짓 경고가 뜬다.
     */
    static SyncWindow resolveWindow(LocalDate today, LocalDate latestTransactionDate, LocalDate lastSyncedDate) {
        LocalDate lowerBound = today.minusDays(LOOKBACK_DAYS);
        if (latestTransactionDate == null) {
            return new SyncWindow(lowerBound, null, null);
        }
        LocalDate oldestAllowed = today.minusDays(MAX_LOOKBACK_DAYS);
        if (latestTransactionDate.isBefore(oldestAllowed)) {
            LocalDate coveredThrough = lastSyncedDate != null && lastSyncedDate.isAfter(latestTransactionDate)
                    ? lastSyncedDate : latestTransactionDate;
            return coveredThrough.isBefore(oldestAllowed)
                    ? new SyncWindow(oldestAllowed, coveredThrough, oldestAllowed.minusDays(1))
                    : new SyncWindow(oldestAllowed, null, null);
        }
        LocalDate fromLatest = latestTransactionDate.minusDays(1);
        LocalDate wanted = fromLatest.isBefore(lowerBound) ? fromLatest : lowerBound;
        return new SyncWindow(wanted.isBefore(oldestAllowed) ? oldestAllowed : wanted, null, null);
    }
}
