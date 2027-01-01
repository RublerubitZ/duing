package com.duing.domain.fee;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.FeePolicyFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.entity.ClubMemberRole;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.fee.entity.Bank;
import com.duing.domain.fee.entity.BankMatchingSetting;
import com.duing.domain.fee.entity.BillingType;
import com.duing.domain.fee.entity.FeeAccount;
import com.duing.domain.fee.entity.FeeBill;
import com.duing.domain.fee.entity.FeePolicy;
import com.duing.domain.fee.entity.FeeStatus;
import com.duing.domain.fee.entity.PaymentMethod;
import com.duing.domain.fee.repository.BankMatchingSettingRepository;
import com.duing.domain.fee.repository.FeeAccountRepository;
import com.duing.domain.fee.repository.FeeBillRepository;
import com.duing.domain.fee.repository.FeePolicyRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import com.duing.global.bank.BankApiClient;
import com.duing.global.bank.dto.BankTransactionData;
import com.duing.global.bank.dto.TransactionLookupCommand;
import com.duing.global.bank.dto.TransactionLookupResult;
import com.duing.global.crypto.FeeAccountCipher;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import io.restassured.response.Response;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.context.annotation.Primary;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 동기화(BE-4) ↔ 자동매칭(BE-5b) 연결 검증. 적재 직후 매처가 신규 PENDING 입금을 돌며
 * {@code SyncResult.autoMatched}/{@code pendingReview} 를 채우고, 매칭 성공 시 납부·청구 전이·자동확인 알림까지
 * 이어지는지 확인한다. BANK API 는 stub 으로 대체한다.
 */
@Import({TestcontainersConfiguration.class, BankTransactionSyncMatchTest.StubBankApiConfig.class})
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class BankTransactionSyncMatchTest extends IntegrationTestBase {

    private static final String ACCOUNT_PASSWORD = "test-pw";
    private static final String RESIDENT_NUMBER = "000000";

    static class StubBankApiClient implements BankApiClient {

        volatile List<BankTransactionData> transactionsToReturn = List.of();
        volatile TransactionLookupCommand capturedLookup;

        void reset() {
            transactionsToReturn = List.of();
            capturedLookup = null;
        }

        @Override
        public TransactionLookupResult getTransactions(TransactionLookupCommand command) {
            this.capturedLookup = command;
            return new TransactionLookupResult(transactionsToReturn, true);
        }
    }

    @TestConfiguration
    static class StubBankApiConfig {
        @Bean
        @Primary
        StubBankApiClient stubBankApiClient() {
            return new StubBankApiClient();
        }
    }

    @LocalServerPort
    int port;

    @Autowired
    UserRepository userRepository;
    @Autowired
    ClubRepository clubRepository;
    @Autowired
    ClubMemberRepository clubMemberRepository;
    @Autowired
    FeePolicyRepository feePolicyRepository;
    @Autowired
    FeeBillRepository feeBillRepository;
    @Autowired
    FeeAccountRepository feeAccountRepository;
    @Autowired
    BankMatchingSettingRepository bankMatchingSettingRepository;
    @Autowired
    JwtTokenProvider jwtTokenProvider;
    @Autowired
    FeeAccountCipher feeAccountCipher;
    @Autowired
    StubBankApiClient stubBankApiClient;
    @Autowired
    JdbcTemplate jdbcTemplate;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        stubBankApiClient.reset();
    }

    /** NH 회비 계좌 + 자동매칭 사용 가능 설정을 갖춘 동아리를 만들고 저장된 Club 을 반환한다. */
    private Club saveEnabledClub(String clubName) {
        return saveEnabledClub(clubName, Bank.NH);
    }

    private Club saveEnabledClub(String clubName, Bank bank) {
        Club club = clubRepository.save(ClubFixture.academic(clubName));
        Long clubId = club.getId();
        // Club.create 기본 상태는 PENDING_APPROVAL — 거래 동기화(총무 경로)는 운영 행위 게이트(Part C)로
        // ACTIVE 동아리만 허용되므로, 상태 차단 자체를 검증하는 테스트가 아닌 한 ACTIVE 로 둔다.
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", clubId);
        String encrypted = feeAccountCipher.encrypt("352-1234-5678-90", clubId);
        feeAccountRepository.save(FeeAccount.create(clubId, bank, encrypted, "동아리회비"));
        BankMatchingSetting setting = BankMatchingSetting.of(clubId);
        setting.activate();
        bankMatchingSettingRepository.save(setting);
        return club;
    }

    private FeePolicy savePolicy(Long clubId) {
        return feePolicyRepository.save(FeePolicyFixture.of(clubId, BillingType.MONTHLY, 10000L));
    }

    private User joinAs(Club club, ClubMemberRole role) {
        return joinAs(club, role, UserFixture.unique());
    }

    private User joinAs(Club club, ClubMemberRole role, User newUser) {
        User user = userRepository.save(newUser);
        clubMemberRepository.save(ClubMember.of(club, user, role));
        return user;
    }

    private FeeBill saveBill(Long clubId, Long policyId, Long userId, long amount, String period) {
        LocalDate start = LocalDate.parse(period + "-01");
        LocalDate end = start.withDayOfMonth(start.lengthOfMonth());
        return feeBillRepository.save(FeeBill.issue(clubId, userId, policyId, amount, period, start, end, end));
    }

    private String tokenOf(User user) {
        return jwtTokenProvider.createToken(user.getId(), user.getRole().name());
    }

    private BankTransactionData deposit(LocalDateTime at, long amount, String counterparty) {
        String rawJson = "{\"type\":\"deposit\",\"amount\":" + amount + "}";
        return new BankTransactionData(at, amount, 100000L, "deposit", counterparty,
                "회비 입금", "대구지점", "메모", rawJson);
    }

    private Response syncAs(String token, Long clubId) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + token)
                .contentType(ContentType.JSON)
                .body(Map.of("accountPassword", ACCOUNT_PASSWORD, "residentNumber", RESIDENT_NUMBER))
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/sync");
    }

    /** 이전 동기화가 남긴 거래 1건을 그 날짜 10:00(KST)으로 적재한다 — 마지막 거래일 기준점. bankCode 로 옛 계좌 거래를 흉내 낸다. */
    private void insertStoredTransaction(Long clubId, String bankCode, LocalDate kstDate) {
        jdbcTemplate.update("""
                INSERT INTO bank_transaction
                    (club_id, bank_code, transaction_at, amount, balance, counterparty,
                     transaction_type, match_status, matched_fee_bill_id, transaction_hash,
                     raw_payload, created_at, updated_at)
                VALUES (?, ?, ?::timestamptz, 10000, 50000, NULL, 'DEPOSIT', 'IGNORED', NULL, ?, '{}'::jsonb, now(), now())
                """,
                clubId, bankCode, kstDate.atTime(10, 0).atZone(ZoneId.of("Asia/Seoul")).toInstant().toString(),
                "seed-" + clubId + "-" + kstDate);
    }

    @Test
    @DisplayName("동기화한 입금이 잔액 일치 미납 청구 1건과 만나면 자동매칭되어 autoMatched=1·청구 PAID·TRANSFER 납부·자동확인 알림이 생성된다")
    void syncAutoMatchesSingleCandidate() {
        Club club = saveEnabledClub("자동매칭동아리");
        Long clubId = club.getId();
        FeePolicy policy = savePolicy(clubId);
        User leader = joinAs(club, ClubMemberRole.LEADER);
        User member = joinAs(club, ClubMemberRole.MEMBER);
        FeeBill bill = saveBill(clubId, policy.getId(), member.getId(), 10000L, "2026-07");

        LocalDateTime now = LocalDateTime.now();
        stubBankApiClient.transactionsToReturn = List.of(deposit(now.minusDays(1), 10000L, "홍길동"));

        syncAs(tokenOf(leader), clubId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.fetched", equalTo(1))
                .body("data.newlyStored", equalTo(1))
                .body("data.autoMatched", equalTo(1))
                .body("data.pendingReview", equalTo(0));

        // 청구 PAID
        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PAID);

        // 납부: TRANSFER · bank_transaction_id 연결
        String method = jdbcTemplate.queryForObject(
                "SELECT method FROM payment WHERE fee_bill_id = ?", String.class, bill.getId());
        Long linkedTxId = jdbcTemplate.queryForObject(
                "SELECT bank_transaction_id FROM payment WHERE fee_bill_id = ?", Long.class, bill.getId());
        Long depositTxId = jdbcTemplate.queryForObject(
                "SELECT id FROM bank_transaction WHERE club_id = ? AND transaction_type = 'DEPOSIT'",
                Long.class, clubId);
        assertThat(method).isEqualTo(PaymentMethod.TRANSFER.name());
        assertThat(linkedTxId).isEqualTo(depositTxId);

        // 거래는 AUTO_MATCHED 로 전이
        String matchStatus = jdbcTemplate.queryForObject(
                "SELECT match_status FROM bank_transaction WHERE id = ?", String.class, depositTxId);
        assertThat(matchStatus).isEqualTo("AUTO_MATCHED");

        // 자동확인 알림(FEE_PAID_CONFIRMED, "자동으로" 문구)이 회원에게 생성 — AFTER_COMMIT 리스너는 매칭 트랜잭션 커밋 시 동기 발화.
        Long autoConfirmedCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notification WHERE user_id = ? AND type = 'FEE_PAID_CONFIRMED' AND body LIKE ?",
                Long.class, member.getId(), "%자동으로 확인%");
        assertThat(autoConfirmedCount).isEqualTo(1L);
    }

    @Test
    @DisplayName("동기화한 입금이 잔액보다 작으면(부분 금액) 자동매칭은 부분 납부를 하지 않아 autoMatched=0·검토 대기로 남고 청구는 그대로다")
    void syncDoesNotAutoMatchPartialDeposit() {
        Club club = saveEnabledClub("부분입금동아리");
        Long clubId = club.getId();
        FeePolicy policy = savePolicy(clubId);
        User leader = joinAs(club, ClubMemberRole.LEADER);
        User member = joinAs(club, ClubMemberRole.MEMBER);
        FeeBill bill = saveBill(clubId, policy.getId(), member.getId(), 10000L, "2026-07"); // 잔액 10000

        LocalDateTime now = LocalDateTime.now();
        stubBankApiClient.transactionsToReturn = List.of(deposit(now.minusDays(1), 5000L, "홍길동")); // 부분 입금 5000

        syncAs(tokenOf(leader), clubId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.fetched", equalTo(1))
                .body("data.newlyStored", equalTo(1))
                .body("data.autoMatched", equalTo(0))
                .body("data.pendingReview", equalTo(1));

        // 자동매칭은 정확 일치만 하므로 부분 입금은 PENDING 으로 남고 청구·납부는 변동이 없다.
        String matchStatus = jdbcTemplate.queryForObject(
                "SELECT match_status FROM bank_transaction WHERE club_id = ? AND transaction_type = 'DEPOSIT'",
                String.class, clubId);
        assertThat(matchStatus).isEqualTo("PENDING");
        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PENDING);
        Integer paymentCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM payment p JOIN fee_bill b ON p.fee_bill_id = b.id WHERE b.club_id = ?",
                Integer.class, clubId);
        assertThat(paymentCount).isZero();
    }

    @Test
    @DisplayName("동기화한 입금에 잔액 일치 미납 청구 후보가 2건(비KB)이면 자동매칭하지 않아 autoMatched=0·검토 대기(pendingReview)로 남는다")
    void syncLeavesAmbiguousNonKbDepositPending() {
        Club club = saveEnabledClub("모호동아리"); // NH(비KB)
        Long clubId = club.getId();
        FeePolicy policy = savePolicy(clubId);
        User leader = joinAs(club, ClubMemberRole.LEADER);
        User memberOne = joinAs(club, ClubMemberRole.MEMBER);
        User memberTwo = joinAs(club, ClubMemberRole.MEMBER);
        saveBill(clubId, policy.getId(), memberOne.getId(), 10000L, "2026-07");
        saveBill(clubId, policy.getId(), memberTwo.getId(), 10000L, "2026-08");

        LocalDateTime now = LocalDateTime.now();
        stubBankApiClient.transactionsToReturn = List.of(deposit(now.minusDays(1), 10000L, "홍길동"));

        syncAs(tokenOf(leader), clubId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.fetched", equalTo(1))
                .body("data.newlyStored", equalTo(1))
                .body("data.autoMatched", equalTo(0))
                .body("data.pendingReview", equalTo(1));

        // 입금은 매칭되지 않고 PENDING 으로 남는다.
        String matchStatus = jdbcTemplate.queryForObject(
                "SELECT match_status FROM bank_transaction WHERE club_id = ? AND transaction_type = 'DEPOSIT'",
                String.class, clubId);
        assertThat(matchStatus).isEqualTo("PENDING");
        // 어떤 청구도 납부되지 않았다.
        Integer paymentCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM payment p JOIN fee_bill b ON p.fee_bill_id = b.id WHERE b.club_id = ?",
                Integer.class, clubId);
        assertThat(paymentCount).isZero();
    }

    @Test
    @DisplayName("나간 부원과 입금자명이 같은 KB 입금은 자동 확정되지 않고 검토 큐에 남는다")
    void syncLeavesKbDepositNamedAfterFormerMemberPending() {
        Club club = saveEnabledClub("나간부원동아리", Bank.KB);
        Long clubId = club.getId();
        FeePolicy policy = savePolicy(clubId);
        User leader = joinAs(club, ClubMemberRole.LEADER);
        User left = joinAs(club, ClubMemberRole.MEMBER, UserFixture.withName("김철수"));
        User current = joinAs(club, ClubMemberRole.MEMBER, UserFixture.withName("이영희"));
        FeeBill leftBill = saveBill(clubId, policy.getId(), left.getId(), 10000L, "2026-07");
        FeeBill currentBill = saveBill(clubId, policy.getId(), current.getId(), 10000L, "2026-07");
        clubMemberRepository.delete(clubMemberRepository.findByClubIdAndUserId(clubId, left.getId()).orElseThrow());

        // 현재 부원 이름의 입금은 같은 동기화에서 자동 확정된다 — 나간 부원 쪽만 남는 이유가 이름임을 가른다.
        LocalDateTime now = LocalDateTime.now();
        stubBankApiClient.transactionsToReturn = List.of(
                deposit(now.minusDays(1), 10000L, "김철수"),
                deposit(now.minusDays(1), 10000L, "이영희"));

        syncAs(tokenOf(leader), clubId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.newlyStored", equalTo(2))
                .body("data.autoMatched", equalTo(1))
                .body("data.pendingReview", equalTo(1));

        assertThat(feeBillRepository.findById(leftBill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PENDING);
        assertThat(feeBillRepository.findById(currentBill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PAID);
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + tokenOf(leader))
                .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions?status=PENDING")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content.counterparty", contains("김철수"))
                .body("data.content[0].candidates.feeBillId", contains(leftBill.getId().intValue()))
                .body("data.content[0].candidates.formerMemberName", contains("김철수"));
    }

    @Test
    @DisplayName("쉰 기간에서 되살린 14일보다 오래된 입금은 잔액 일치 미납 청구가 1건이어도 자동매칭하지 않고 검토 대기로 남긴다")
    void syncSkipsAutoMatchForDepositOlderThanLookback() {
        Club club = saveEnabledClub("쉰기간매칭동아리");
        Long clubId = club.getId();
        FeePolicy policy = savePolicy(clubId);
        User leader = joinAs(club, ClubMemberRole.LEADER);
        User member = joinAs(club, ClubMemberRole.MEMBER);
        FeeBill bill = saveBill(clubId, policy.getId(), member.getId(), 10000L, "2026-07");
        // 실제 시계라 상대 날짜로 둔다 — 25일 전 마지막 거래, 20일 전 입금(자동매칭 범위 14일과 6일 여유).
        insertStoredTransaction(clubId, "NH", LocalDate.now(ZoneId.of("Asia/Seoul")).minusDays(25));
        stubBankApiClient.transactionsToReturn = List.of(deposit(LocalDateTime.now().minusDays(20), 10000L, "홍길동"));

        syncAs(tokenOf(leader), clubId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.newlyStored", equalTo(1))
                .body("data.autoMatched", equalTo(0))     // 수정 전 1
                .body("data.pendingReview", equalTo(1));  // 수정 전 0

        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PENDING);
        Integer paymentCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM payment WHERE fee_bill_id = ?", Integer.class, bill.getId());
        assertThat(paymentCount).isZero();
        // seed 행(마지막 거래 기준점)을 빼고 이번에 적재된 입금만 본다.
        String matchStatus = jdbcTemplate.queryForObject(
                "SELECT match_status FROM bank_transaction WHERE club_id = ? AND transaction_hash NOT LIKE 'seed-%'",
                String.class, clubId);
        assertThat(matchStatus).isEqualTo("PENDING");
    }

    @Test
    @DisplayName("직전 마지막 거래보다 앞선 새 입금은 14일 안이고 잔액 일치 미납 청구가 1건이어도 자동매칭하지 않고 검토 대기로 남긴다")
    void syncSkipsAutoMatchForNewDepositBeforeLatestStored() {
        Club club = saveEnabledClub("늦은입금동아리");
        Long clubId = club.getId();
        FeePolicy policy = savePolicy(clubId);
        User leader = joinAs(club, ClubMemberRole.LEADER);
        User member = joinAs(club, ClubMemberRole.MEMBER);
        FeeBill bill = saveBill(clubId, policy.getId(), member.getId(), 10000L, "2026-07");
        // 은행이 메모·지점을 바꿔 다시 준 입금(해시가 달라 새 행)을 흉내 낸다 — 마지막 거래 3일 전 10:00, 입금 5일 전 09:00(KST).
        LocalDate todayKst = LocalDate.now(ZoneId.of("Asia/Seoul"));
        insertStoredTransaction(clubId, "NH", todayKst.minusDays(3));
        stubBankApiClient.transactionsToReturn = List.of(deposit(todayKst.minusDays(5).atTime(9, 0), 10000L, "홍길동"));

        syncAs(tokenOf(leader), clubId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.newlyStored", equalTo(1))
                .body("data.autoMatched", equalTo(0))     // 수정 전 1
                .body("data.pendingReview", equalTo(1));  // 수정 전 0

        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PENDING);
        Integer paymentCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM payment WHERE fee_bill_id = ?", Integer.class, bill.getId());
        assertThat(paymentCount).isZero();
        String matchStatus = jdbcTemplate.queryForObject(
                "SELECT match_status FROM bank_transaction WHERE club_id = ? AND transaction_hash NOT LIKE 'seed-%'",
                String.class, clubId);
        assertThat(matchStatus).isEqualTo("PENDING");
    }

    @Test
    @DisplayName("직전 마지막 거래와 시각이 같은 새 입금은 잔액 일치 미납 청구가 1건이어도 자동매칭하지 않고 검토 대기로 남긴다")
    void syncSkipsAutoMatchForNewDepositAtLatestStoredTime() {
        Club club = saveEnabledClub("같은시각입금동아리");
        Long clubId = club.getId();
        FeePolicy policy = savePolicy(clubId);
        User leader = joinAs(club, ClubMemberRole.LEADER);
        User member = joinAs(club, ClubMemberRole.MEMBER);
        FeeBill bill = saveBill(clubId, policy.getId(), member.getId(), 10000L, "2026-07");
        // 경계 — 마지막 거래(insertStoredTransaction 의 10:00)와 새 입금이 둘 다 3일 전 10:00(KST)이다.
        LocalDate todayKst = LocalDate.now(ZoneId.of("Asia/Seoul"));
        insertStoredTransaction(clubId, "NH", todayKst.minusDays(3));
        stubBankApiClient.transactionsToReturn = List.of(deposit(todayKst.minusDays(3).atTime(10, 0), 10000L, "홍길동"));

        syncAs(tokenOf(leader), clubId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.newlyStored", equalTo(1))
                .body("data.autoMatched", equalTo(0))
                .body("data.pendingReview", equalTo(1));

        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PENDING);
    }

    @Test
    @DisplayName("직전 마지막 거래 뒤의 새 입금은 잔액 일치 미납 청구 1건과 만나면 그대로 자동매칭한다")
    void syncAutoMatchesNewDepositAfterLatestStored() {
        Club club = saveEnabledClub("이어받기동아리");
        Long clubId = club.getId();
        FeePolicy policy = savePolicy(clubId);
        User leader = joinAs(club, ClubMemberRole.LEADER);
        User member = joinAs(club, ClubMemberRole.MEMBER);
        FeeBill bill = saveBill(clubId, policy.getId(), member.getId(), 10000L, "2026-07");
        // 마지막 거래 5일 전 10:00, 입금 1일 전 09:00(KST).
        LocalDate todayKst = LocalDate.now(ZoneId.of("Asia/Seoul"));
        insertStoredTransaction(clubId, "NH", todayKst.minusDays(5));
        stubBankApiClient.transactionsToReturn = List.of(deposit(todayKst.minusDays(1).atTime(9, 0), 10000L, "홍길동"));

        syncAs(tokenOf(leader), clubId)
                .then().statusCode(HttpStatus.OK.value())
                .body("data.newlyStored", equalTo(1))
                .body("data.autoMatched", equalTo(1))
                .body("data.pendingReview", equalTo(0));

        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PAID);
    }
}
