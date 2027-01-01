package com.duing.domain.fee;

import static org.assertj.core.api.Assertions.assertThat;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.equalTo;
import static org.hamcrest.Matchers.hasSize;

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
import com.duing.domain.fee.entity.BankTransaction;
import com.duing.domain.fee.entity.BillingType;
import com.duing.domain.fee.entity.FeeBill;
import com.duing.domain.fee.entity.FeePolicy;
import com.duing.domain.fee.entity.FeeStatus;
import com.duing.domain.fee.entity.MatchStatus;
import com.duing.domain.fee.entity.Payment;
import com.duing.domain.fee.entity.PaymentMethod;
import com.duing.domain.fee.entity.PaymentStatus;
import com.duing.domain.fee.entity.TransactionType;
import com.duing.domain.fee.repository.BankTransactionRepository;
import com.duing.domain.fee.repository.FeeBillRepository;
import com.duing.domain.fee.repository.FeePolicyRepository;
import com.duing.domain.fee.repository.PaymentRepository;
import com.duing.domain.fee.service.BankTransactionReviewService;
import com.duing.domain.fee.service.dto.query.BankTransactionView;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.http.ContentType;
import jakarta.persistence.EntityManagerFactory;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.Comparator;
import java.util.List;
import java.util.Map;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 검토 큐 API(BE-6) 검증. PENDING 입금 + 후보 청구를 직접 적재해 목록·승인·무시·매칭취소 흐름과
 * 권한·상태 가드(403/404/409/400)를 확인한다. BANK API 호출은 검토 단계에 필요 없어 stub 도 두지 않는다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class LeaderBankTransactionReviewTest extends IntegrationTestBase {

    private static final long DEPOSIT_AMOUNT = 10000L;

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
    PaymentRepository paymentRepository;
    @Autowired
    BankTransactionRepository bankTransactionRepository;
    @Autowired
    JwtTokenProvider jwtTokenProvider;
    @Autowired
    JdbcTemplate jdbcTemplate;
    @Autowired
    BankTransactionReviewService bankTransactionReviewService;
    @Autowired
    EntityManagerFactory entityManagerFactory;

    private final AtomicInteger hashCounter = new AtomicInteger();

    // 시한폭탄 금지 — 절대 회차 대신 상대 월을 쓴다. 두 회차 사이의 마감일 순서(이른 달 → 늦은 달)와, 둘 다 마감일이 아직 미래라는 것만 의미가 있다.
    private final String earlierPeriod = YearMonth.now().plusMonths(1).toString();
    private final String laterPeriod = YearMonth.now().plusMonths(2).toString();

    private Club club;
    private Long clubId;
    private Long policyId;
    private User leader;
    private String leaderToken;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;
        club = clubRepository.save(ClubFixture.academic("회비동아리"));
        clubId = club.getId();
        // Club.create 기본 상태는 PENDING_APPROVAL — 거래 검토·매칭(총무 경로)은 운영 행위 게이트(Part C)로
        // ACTIVE 동아리만 허용되므로, 상태 차단 자체를 검증하는 테스트가 아닌 한 ACTIVE 로 둔다.
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", clubId);
        leader = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        FeePolicy policy = feePolicyRepository.save(FeePolicyFixture.of(clubId, BillingType.MONTHLY, DEPOSIT_AMOUNT));
        policyId = policy.getId();
        leaderToken = jwtTokenProvider.createToken(leader.getId(), leader.getRole().name());
    }

    private User joinMember(Club targetClub) {
        User member = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.of(targetClub, member, ClubMemberRole.MEMBER));
        return member;
    }

    private User joinMemberWithName(Club targetClub, String name) {
        User member = userRepository.save(UserFixture.withName(name));
        clubMemberRepository.save(ClubMember.of(targetClub, member, ClubMemberRole.MEMBER));
        return member;
    }

    private void leaveClub(User member) {
        clubMemberRepository.delete(clubMemberRepository.findByClubIdAndUserId(clubId, member.getId()).orElseThrow());
    }

    private FeeBill saveBill(Long ownerClubId, Long ownerPolicyId, Long userId, long amount, String period) {
        LocalDate start = LocalDate.parse(period + "-01");
        LocalDate end = start.withDayOfMonth(start.lengthOfMonth());
        return feeBillRepository.save(FeeBill.issue(ownerClubId, userId, ownerPolicyId, amount, period, start, end, end));
    }

    /** PENDING 입금 거래 1건을 적재한다. transaction_hash 유니크 제약을 피하려 카운터로 고유 해시를 부여한다. */
    private BankTransaction savePendingDeposit(Long ownerClubId, long amount, String counterparty) {
        String hash = "hash-" + hashCounter.incrementAndGet();
        BankTransaction transaction = BankTransaction.ingest(
                ownerClubId, "011", LocalDateTime.of(2026, 6, 10, 12, 0).atZone(ZoneId.of("Asia/Seoul")).toInstant(),
                amount, 100000L,
                counterparty, TransactionType.DEPOSIT, hash, "{\"type\":\"deposit\"}");
        return bankTransactionRepository.save(transaction);
    }

    /** 입금 거래를 청구에 매칭(MANUAL/AUTO)하고, 연결된 ACTIVE TRANSFER 납부 1건을 적재한다(검토취소 입력 상태). */
    private BankTransaction saveMatchedDeposit(FeeBill bill, MatchStatus matchStatus) {
        return saveMatchedDeposit(bill, matchStatus, "홍길동");
    }

    /** 입금자명을 지정해 매칭된 거래를 적재한다(입금자명 ↔ 매칭 회원명 대조 검증용). */
    private BankTransaction saveMatchedDeposit(FeeBill bill, MatchStatus matchStatus, String counterparty) {
        BankTransaction transaction = savePendingDeposit(bill.getClubId(), bill.getAmount(), counterparty);
        transaction.matchTo(bill.getId(), matchStatus);
        bankTransactionRepository.save(transaction);
        Payment payment = Payment.record(bill.getId(), bill.getAmount(), PaymentMethod.TRANSFER,
                transaction.getTransactionAt(), leader.getId(), "BANK 매칭");
        payment.linkBankTransaction(transaction.getId());
        paymentRepository.save(payment);
        bill.updateStatus(FeeStatus.PAID);
        feeBillRepository.save(bill);
        return transaction;
    }

    private io.restassured.specification.RequestSpecification authed(String token) {
        return RestAssured.given().header(HttpHeaders.AUTHORIZATION, "Bearer " + token);
    }

    @Test
    @DisplayName("검토 큐 조회: PENDING 입금에 후보 청구가 due_date 오름차순으로 동봉된다")
    void listAttachesCandidatesSortedByDueDate() {
        User memberJuly = joinMember(club);
        User memberAugust = joinMember(club);
        // 마감일이 더 늦은 8월 회차를 먼저 적재해도 후보는 due_date 오름차순(7월 → 8월)으로 정렬돼야 한다.
        FeeBill august = saveBill(clubId, policyId, memberAugust.getId(), DEPOSIT_AMOUNT, "2026-08");
        FeeBill july = saveBill(clubId, policyId, memberJuly.getId(), DEPOSIT_AMOUNT, "2026-07");
        savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        authed(leaderToken)
                .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content", hasSize(1))
                .body("data.content[0].matchStatus", equalTo("PENDING"))
                .body("data.content[0].candidates", hasSize(2))
                .body("data.content[0].candidates.feeBillId",
                        contains(july.getId().intValue(), august.getId().intValue()))
                .body("data.content[0].candidates.billingPeriod", contains("2026-07", "2026-08"));
    }

    @Test
    @DisplayName("검토 큐 조회: 거래 시각이 같은 입금이 많아도 페이지를 넘기면 겹치거나 빠지지 않는다")
    void listPagesThroughSameTimeDepositsWithoutDuplicateOrGap() {
        // 시각을 주지 않는 은행의 거래는 그날 자정으로 저장된다 — 사흘에 나눠 100건을 넣어 같은 시각이 여러 페이지에 걸치게 한다.
        jdbcTemplate.update("""
                INSERT INTO bank_transaction (club_id, bank_code, transaction_at, amount, transaction_type,
                                              match_status, transaction_hash, raw_payload)
                SELECT ?, '011', TIMESTAMPTZ '2026-06-10 00:00+09' + (n % 3) * INTERVAL '1 day', 10000, 'DEPOSIT',
                       'PENDING', 'same-time-' || n, '{}'
                FROM generate_series(1, 100) n
                """, clubId);
        // 매칭했다 취소한 거래는 행이 다시 쓰여 저장 위치가 바뀐다 — 순서가 저장 위치에 기대면(인덱스를 거꾸로 읽는 계획) 여기서 드러난다.
        jdbcTemplate.update("UPDATE bank_transaction SET match_status = 'MANUAL_MATCHED' WHERE club_id = ? AND id % 7 = 0", clubId);
        jdbcTemplate.update("UPDATE bank_transaction SET match_status = 'PENDING' WHERE club_id = ? AND match_status = 'MANUAL_MATCHED'", clubId);
        List<Integer> newestFirstIds = jdbcTemplate.queryForList(
                "SELECT id FROM bank_transaction WHERE club_id = ? ORDER BY transaction_at DESC, id DESC",
                Integer.class, clubId);

        List<Integer> pagedIds = IntStream.range(0, 5)
                .mapToObj(page -> authed(leaderToken)
                        .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions?page=" + page)
                        .then().statusCode(HttpStatus.OK.value())
                        .extract().jsonPath().getList("data.content.id", Integer.class))
                .flatMap(List::stream)
                .toList();

        assertThat(pagedIds).containsExactlyElementsOf(newestFirstIds);
    }

    @Test
    @DisplayName("검토 큐 조회: 같은 금액의 PENDING 입금이 여러 건이면 모든 행에 같은 후보 목록이 같은 정렬로 동봉된다")
    void listAttachesSameCandidatesToEveryDepositOfSameAmount() {
        User memberEarlier = joinMember(club);
        User memberLater = joinMember(club);
        // 마감일이 더 늦은 회차를 먼저 적재해도 후보는 due_date 오름차순으로 정렬돼야 한다(행마다 동일).
        FeeBill laterBill = saveBill(clubId, policyId, memberLater.getId(), DEPOSIT_AMOUNT, laterPeriod);
        FeeBill earlierBill = saveBill(clubId, policyId, memberEarlier.getId(), DEPOSIT_AMOUNT, earlierPeriod);
        savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");
        savePendingDeposit(clubId, DEPOSIT_AMOUNT, "김두잉");

        // 두 행의 기대 후보가 같아 거래 정렬(동일 transaction_at)에 의존하지 않는다.
        authed(leaderToken)
                .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content", hasSize(2))
                .body("data.content[0].candidates.feeBillId",
                        contains(earlierBill.getId().intValue(), laterBill.getId().intValue()))
                .body("data.content[1].candidates.feeBillId",
                        contains(earlierBill.getId().intValue(), laterBill.getId().intValue()));
    }

    @Test
    @DisplayName("검토 큐 조회: 금액이 다른 PENDING 입금이 섞이면 각 행에 자기 금액의 후보만 동봉된다")
    void listAttachesOnlyOwnAmountCandidatesWhenAmountsAreMixed() {
        long otherAmount = DEPOSIT_AMOUNT + 5000L;
        User memberOfDepositAmount = joinMember(club);
        User memberOfOtherAmount = joinMember(club);
        FeeBill billOfDepositAmount =
                saveBill(clubId, policyId, memberOfDepositAmount.getId(), DEPOSIT_AMOUNT, earlierPeriod);
        FeeBill billOfOtherAmount =
                saveBill(clubId, policyId, memberOfOtherAmount.getId(), otherAmount, earlierPeriod);
        savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");
        savePendingDeposit(clubId, otherAmount, "김두잉");

        // 행 순서(동일 transaction_at)에 기대지 않도록 금액으로 행을 찾아 검증한다.
        authed(leaderToken)
                .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content", hasSize(2))
                .body("data.content.find { it.amount == " + DEPOSIT_AMOUNT + " }.candidates.feeBillId",
                        contains(billOfDepositAmount.getId().intValue()))
                .body("data.content.find { it.amount == " + otherAmount + " }.candidates.feeBillId",
                        contains(billOfOtherAmount.getId().intValue()));
    }

    @Test
    @DisplayName("검토 큐 조회의 매칭 후보 쿼리는 PENDING 입금 건수와 무관하게 페이지당 1회이고, PENDING 이 없으면 나가지 않는다")
    void candidateQueryCountIsConstantPerPage() {
        // HTTP 경유는 서버 스레드의 인증·인가 쿼리가 전역 통계에 섞여 계측이 흔들리므로 서비스를 직접 호출한다.
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        Pageable pageable = PageRequest.of(0, 20);
        // 워밍업: 세션 최초 쿼리의 1회성 준비 비용을 계측에서 배제한다(RecruitmentPublicQueryCountTest 전례).
        bankTransactionReviewService.list(clubId, leader.getId(), List.of(MatchStatus.PENDING), pageable);

        // 기준선: PENDING 이 0건이면 후보 조회가 아예 나가지 않는다.
        long beforeEmpty = statistics.getPrepareStatementCount();
        bankTransactionReviewService.list(clubId, leader.getId(), List.of(MatchStatus.PENDING), pageable);
        long emptyPageQueries = statistics.getPrepareStatementCount() - beforeEmpty;

        User member = joinMember(club);
        saveBill(clubId, policyId, member.getId(), DEPOSIT_AMOUNT, earlierPeriod);
        savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        long beforeSingle = statistics.getPrepareStatementCount();
        Page<BankTransactionView> singlePendingPage =
                bankTransactionReviewService.list(clubId, leader.getId(), List.of(MatchStatus.PENDING), pageable);
        long singlePendingQueries = statistics.getPrepareStatementCount() - beforeSingle;

        // 금액이 서로 달라야 행마다 후보 조회가 필요했던 옛 경로와 배치 경로가 갈린다.
        savePendingDeposit(clubId, DEPOSIT_AMOUNT + 1000L, "김두잉");
        savePendingDeposit(clubId, DEPOSIT_AMOUNT + 2000L, "이두잉");

        long beforeMultiple = statistics.getPrepareStatementCount();
        Page<BankTransactionView> multiplePendingPage =
                bankTransactionReviewService.list(clubId, leader.getId(), List.of(MatchStatus.PENDING), pageable);
        long multiplePendingQueries = statistics.getPrepareStatementCount() - beforeMultiple;

        assertThat(singlePendingPage.getContent()).hasSize(1);
        assertThat(multiplePendingPage.getContent()).hasSize(3);
        // 서로 다른 금액 3건이어도 후보 조회는 IN 배치 1문 — PENDING 1건일 때와 쿼리 수가 같다.
        assertThat(multiplePendingQueries).isEqualTo(singlePendingQueries);
        // PENDING 이 있으면 후보 쿼리 1문이 더해지고, 없으면 더해지지 않는다.
        assertThat(singlePendingQueries).isEqualTo(emptyPageQueries + 1);
    }

    @Test
    @DisplayName("승인 → 거래 MANUAL_MATCHED + payment(TRANSFER, bank_transaction_id) 생성 + 청구 PAID")
    void approveMatchesAndCreatesTransferPayment() {
        User member = joinMember(club);
        FeeBill bill = saveBill(clubId, policyId, member.getId(), DEPOSIT_AMOUNT, "2026-07");
        BankTransaction deposit = savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        authed(leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("feeBillId", bill.getId()))
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + deposit.getId() + "/approve")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PAID);
        assertThat(bankTransactionRepository.findById(deposit.getId()).orElseThrow().getMatchStatus())
                .isEqualTo(MatchStatus.MANUAL_MATCHED);

        String method = jdbcTemplate.queryForObject(
                "SELECT method FROM payment WHERE fee_bill_id = ?", String.class, bill.getId());
        Long linkedTxId = jdbcTemplate.queryForObject(
                "SELECT bank_transaction_id FROM payment WHERE fee_bill_id = ?", Long.class, bill.getId());
        assertThat(method).isEqualTo(PaymentMethod.TRANSFER.name());
        assertThat(linkedTxId).isEqualTo(deposit.getId());
    }

    @Test
    @DisplayName("부분 승인: 잔액 10000 청구에 5000 입금을 승인하면 청구 PARTIAL_PAID + payment 5000(TRANSFER) + 거래 MANUAL_MATCHED + 부분 납부 알림")
    void approveAppliesPartialDepositToBill() {
        User member = joinMember(club);
        // 마감일이 먼 미래(2099-12)라 부분 납부 후 청구는 PARTIAL_PAID 로 남는다(OVERDUE 아님).
        FeeBill bill = saveBill(clubId, policyId, member.getId(), DEPOSIT_AMOUNT, "2099-12");
        BankTransaction deposit = savePendingDeposit(clubId, 5000L, "홍길동");

        authed(leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("feeBillId", bill.getId()))
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + deposit.getId() + "/approve")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus())
                .isEqualTo(FeeStatus.PARTIAL_PAID);
        assertThat(bankTransactionRepository.findById(deposit.getId()).orElseThrow().getMatchStatus())
                .isEqualTo(MatchStatus.MANUAL_MATCHED);

        Long amount = jdbcTemplate.queryForObject(
                "SELECT amount FROM payment WHERE bank_transaction_id = ?", Long.class, deposit.getId());
        String method = jdbcTemplate.queryForObject(
                "SELECT method FROM payment WHERE bank_transaction_id = ?", String.class, deposit.getId());
        assertThat(amount).isEqualTo(5000L);
        assertThat(method).isEqualTo(PaymentMethod.TRANSFER.name());

        // 부분 납부 확인 알림(FEE_PARTIAL_PAYMENT_CONFIRMED)이 회원에게 생성된다(AFTER_COMMIT 동기 발화).
        Long partialNotificationCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM notification WHERE user_id = ? AND type = 'FEE_PARTIAL_PAYMENT_CONFIRMED'",
                Long.class, member.getId());
        assertThat(partialNotificationCount).isEqualTo(1L);
    }

    @Test
    @DisplayName("초과 입금 승인: 입금액이 청구 잔액을 초과하면 400 이고 납부가 생성되지 않는다")
    void approveRejectsOverpay() {
        User member = joinMember(club);
        FeeBill bill = saveBill(clubId, policyId, member.getId(), DEPOSIT_AMOUNT, "2026-07"); // 잔액 10000
        BankTransaction deposit = savePendingDeposit(clubId, 15000L, "홍길동");                // 입금 15000 > 잔액

        authed(leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("feeBillId", bill.getId()))
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + deposit.getId() + "/approve")
                .then().statusCode(HttpStatus.BAD_REQUEST.value());

        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PENDING);
        assertThat(bankTransactionRepository.findById(deposit.getId()).orElseThrow().getMatchStatus())
                .isEqualTo(MatchStatus.PENDING);
        Long paymentCount = jdbcTemplate.queryForObject(
                "SELECT COUNT(*) FROM payment WHERE bank_transaction_id = ?", Long.class, deposit.getId());
        assertThat(paymentCount).isZero();
    }

    @Test
    @DisplayName("완납·취소된 청구 승인 → 400")
    void approveRejectsPaidOrCancelledBill() {
        User paidMember = joinMember(club);
        FeeBill paidBill = saveBill(clubId, policyId, paidMember.getId(), DEPOSIT_AMOUNT, "2026-07");
        // 완납으로 만들어 둔다(매칭 거래 + ACTIVE 납부 + PAID).
        saveMatchedDeposit(paidBill, MatchStatus.MANUAL_MATCHED);
        BankTransaction depositForPaid = savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        authed(leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("feeBillId", paidBill.getId()))
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + depositForPaid.getId() + "/approve")
                .then().statusCode(HttpStatus.BAD_REQUEST.value());

        User cancelledMember = joinMember(club);
        FeeBill cancelledBill = saveBill(clubId, policyId, cancelledMember.getId(), DEPOSIT_AMOUNT, "2026-08");
        cancelledBill.cancel();
        feeBillRepository.save(cancelledBill);
        BankTransaction depositForCancelled = savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        authed(leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("feeBillId", cancelledBill.getId()))
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + depositForCancelled.getId() + "/approve")
                .then().statusCode(HttpStatus.BAD_REQUEST.value());
    }

    @Test
    @DisplayName("매칭 내역 조회: 매칭된 거래에 매칭 회원 이름·회차가 함께 내려와 입금자명과 대조할 수 있다")
    void listMatchedAttachesMatchedMemberNameAndPeriod() {
        // 청구의 주인은 '구승율'이고 입금자명은 '이승민'이라, 총무가 두 이름을 비교해 오매칭을 잡을 수 있어야 한다.
        User member = joinMemberWithName(club, "구승율");
        FeeBill bill = saveBill(clubId, policyId, member.getId(), DEPOSIT_AMOUNT, "2026-07");
        BankTransaction deposit = saveMatchedDeposit(bill, MatchStatus.MANUAL_MATCHED, "이승민");

        authed(leaderToken)
                .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions?status=MANUAL_MATCHED")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content", hasSize(1))
                .body("data.content[0].id", equalTo(deposit.getId().intValue()))
                .body("data.content[0].counterparty", equalTo("이승민"))
                .body("data.content[0].matchedMemberName", equalTo("구승율"))
                .body("data.content[0].matchedBillingPeriod", equalTo("2026-07"));
    }

    @Test
    @DisplayName("매칭 내역 조회: 상태를 여러 개 주면 자동·수동 매칭을 한 목록으로 최신순 페이지로 나누고 다른 상태는 빼며, 전체 건수도 함께 센다")
    void listMergesMultipleStatusesIntoOnePagedList() {
        User member = joinMember(club);
        // 거래 시각이 모두 같아 id 역순이 최신순이다. 자동·수동을 번갈아 넣어, 상태별로 따로 나누면 순서가 어긋나게 한다.
        List<Integer> newestFirstIds = IntStream.rangeClosed(1, 5)
                .mapToObj(monthsAgo -> saveMatchedDeposit(
                        saveBill(clubId, policyId, member.getId(), DEPOSIT_AMOUNT, YearMonth.now().minusMonths(monthsAgo).toString()),
                        monthsAgo % 2 == 0 ? MatchStatus.AUTO_MATCHED : MatchStatus.MANUAL_MATCHED))
                .map(transaction -> transaction.getId().intValue())
                .sorted(Comparator.reverseOrder())
                .toList();
        savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        List<Integer> pagedIds = IntStream.range(0, 3)
                .mapToObj(page -> authed(leaderToken)
                        .when().get("/api/v1/leader/clubs/" + clubId
                                + "/bank-transactions?status=AUTO_MATCHED&status=MANUAL_MATCHED&size=2&page=" + page)
                        .then().statusCode(HttpStatus.OK.value())
                        .body("data.totalElements", equalTo(5))
                        .extract().jsonPath().getList("data.content.id", Integer.class))
                .flatMap(List::stream)
                .toList();

        assertThat(pagedIds).containsExactlyElementsOf(newestFirstIds);
    }

    @Test
    @DisplayName("매칭 내역 조회: 매칭 후 회원이 탈퇴하면 매칭 회원 이름은 null 이고 회차는 그대로 내려온다")
    void listMatchedKeepsPeriodButNullsNameForWithdrawnMember() {
        User member = joinMemberWithName(club, "구승율");
        FeeBill bill = saveBill(clubId, policyId, member.getId(), DEPOSIT_AMOUNT, "2026-07");
        BankTransaction deposit = saveMatchedDeposit(bill, MatchStatus.AUTO_MATCHED, "이승민");
        // 매칭 이후 회원을 탈퇴(soft-delete)시키면 LEFT JOIN ON deletedAt.isNull() 로 이름만 null 로 남는다.
        clubMemberRepository.delete(clubMemberRepository.findByClubIdAndUserId(clubId, member.getId()).orElseThrow());

        authed(leaderToken)
                .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions?status=AUTO_MATCHED")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content", hasSize(1))
                .body("data.content[0].id", equalTo(deposit.getId().intValue()))
                .body("data.content[0].matchedMemberName", org.hamcrest.Matchers.nullValue())
                .body("data.content[0].matchedBillingPeriod", equalTo("2026-07"));
    }

    @Test
    @DisplayName("검토 큐 조회: 후보가 나간 부원이면 이름을 formerMemberName 에만, 현재 부원이면 memberName 에만 담고, 계정을 탈퇴한 사람은 둘 다 비운다")
    void listAttachesFormerMemberNameToCandidates() {
        User current = joinMemberWithName(club, "김현재");
        User left = joinMemberWithName(club, "이나감");
        leaveClub(left);
        User withdrawn = joinMemberWithName(club, "박탈퇴");
        leaveClub(withdrawn);
        userRepository.delete(withdrawn);
        User rejoined = joinMemberWithName(club, "최복귀");
        leaveClub(rejoined);
        clubMemberRepository.save(ClubMember.of(club, rejoined, ClubMemberRole.MEMBER));
        // 후보는 마감일 순이라 회차를 달리해 순서를 고정한다.
        saveBill(clubId, policyId, current.getId(), DEPOSIT_AMOUNT, "2026-07");
        saveBill(clubId, policyId, left.getId(), DEPOSIT_AMOUNT, "2026-08");
        saveBill(clubId, policyId, withdrawn.getId(), DEPOSIT_AMOUNT, "2026-09");
        saveBill(clubId, policyId, rejoined.getId(), DEPOSIT_AMOUNT, "2026-10");
        savePendingDeposit(clubId, DEPOSIT_AMOUNT, "이나감");

        authed(leaderToken)
                .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content[0].candidates.memberName", contains("김현재", null, null, "최복귀"))
                .body("data.content[0].candidates.formerMemberName", contains(null, "이나감", null, null));
    }

    @Test
    @DisplayName("매칭 내역 조회: 매칭된 청구의 주인이 나간 부원이면 이름을 matchedFormerMemberName 에만, 현재 부원이면 matchedMemberName 에만 담는다")
    void listMatchedAttachesFormerMemberName() {
        User current = joinMemberWithName(club, "김현재");
        User left = joinMemberWithName(club, "이나감");
        User withdrawn = joinMemberWithName(club, "박탈퇴");
        saveMatchedDeposit(saveBill(clubId, policyId, current.getId(), DEPOSIT_AMOUNT, "2026-07"), MatchStatus.AUTO_MATCHED);
        saveMatchedDeposit(saveBill(clubId, policyId, left.getId(), DEPOSIT_AMOUNT, "2026-07"), MatchStatus.AUTO_MATCHED);
        saveMatchedDeposit(saveBill(clubId, policyId, withdrawn.getId(), DEPOSIT_AMOUNT, "2026-07"), MatchStatus.AUTO_MATCHED);
        leaveClub(left);
        leaveClub(withdrawn);
        userRepository.delete(withdrawn);

        // 거래 시각이 모두 같아 나중에 넣은 거래가 먼저 온다(탈퇴 → 나감 → 현재).
        authed(leaderToken)
                .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions?status=AUTO_MATCHED")
                .then().statusCode(HttpStatus.OK.value())
                .body("data.content.matchedMemberName", contains(null, null, "김현재"))
                .body("data.content.matchedFormerMemberName", contains(null, "이나감", null));
    }

    @Test
    @DisplayName("타 동아리 청구 승인 → 400(동아리 격리)")
    void approveRejectsOtherClubBill() {
        BankTransaction deposit = savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        // 타 동아리 청구는 운영 동아리 범위에서 잠금 조회되지 않아 매칭 후보가 아니다.
        Club otherClub = clubRepository.save(ClubFixture.academic("다른동아리"));
        FeePolicy otherPolicy = feePolicyRepository.save(
                FeePolicyFixture.of(otherClub.getId(), BillingType.MONTHLY, DEPOSIT_AMOUNT));
        User otherMember = joinMember(otherClub);
        FeeBill otherClubBill = saveBill(otherClub.getId(), otherPolicy.getId(), otherMember.getId(),
                DEPOSIT_AMOUNT, "2026-07");

        authed(leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("feeBillId", otherClubBill.getId()))
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + deposit.getId() + "/approve")
                .then().statusCode(HttpStatus.BAD_REQUEST.value());
    }

    @Test
    @DisplayName("이미 매칭된 거래 승인 → 409")
    void approveAlreadyMatchedConflict() {
        User member = joinMember(club);
        FeeBill bill = saveBill(clubId, policyId, member.getId(), DEPOSIT_AMOUNT, "2026-07");
        BankTransaction matched = saveMatchedDeposit(bill, MatchStatus.MANUAL_MATCHED);

        authed(leaderToken)
                .contentType(ContentType.JSON)
                .body(Map.of("feeBillId", bill.getId()))
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + matched.getId() + "/approve")
                .then().statusCode(HttpStatus.CONFLICT.value());
    }

    @Test
    @DisplayName("무시 → IGNORED")
    void ignoreMarksTransaction() {
        BankTransaction deposit = savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        authed(leaderToken)
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + deposit.getId() + "/ignore")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(bankTransactionRepository.findById(deposit.getId()).orElseThrow().getMatchStatus())
                .isEqualTo(MatchStatus.IGNORED);
    }

    @Test
    @DisplayName("매칭취소 → 연결 payment VOID + 청구 상태 복귀(PENDING/OVERDUE) + 거래 PENDING 복귀")
    void unmatchVoidsPaymentAndResetsTransaction() {
        User member = joinMember(club);
        // 마감일이 미래(다음 달)라 매칭취소 후 청구는 PENDING 으로 복귀해야 한다 — 고정 연월은 그 달이 지나면 OVERDUE 가 된다.
        FeeBill bill = saveBill(clubId, policyId, member.getId(), DEPOSIT_AMOUNT, earlierPeriod);
        BankTransaction matched = saveMatchedDeposit(bill, MatchStatus.MANUAL_MATCHED);

        authed(leaderToken)
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + matched.getId() + "/unmatch")
                .then().statusCode(HttpStatus.NO_CONTENT.value());

        assertThat(bankTransactionRepository.findById(matched.getId()).orElseThrow().getMatchStatus())
                .isEqualTo(MatchStatus.PENDING);
        assertThat(feeBillRepository.findById(bill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PENDING);
        String paymentStatus = jdbcTemplate.queryForObject(
                "SELECT status FROM payment WHERE bank_transaction_id = ?", String.class, matched.getId());
        assertThat(paymentStatus).isEqualTo(PaymentStatus.VOIDED.name());
    }

    @Test
    @DisplayName("청구 납부 내역에서 매칭 납부를 먼저 취소해도 매칭취소가 거래를 매칭 대기로 되돌려, 같은 입금을 다른 청구에 승인할 수 있다")
    void unmatchAfterPaymentVoidedReleasesDepositForAnotherBill() {
        User wrongMember = joinMember(club);
        User rightMember = joinMember(club);
        FeeBill wrongBill = saveBill(clubId, policyId, wrongMember.getId(), DEPOSIT_AMOUNT, earlierPeriod);
        FeeBill rightBill = saveBill(clubId, policyId, rightMember.getId(), DEPOSIT_AMOUNT, laterPeriod);
        BankTransaction deposit = savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");
        String transactionPath = "/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + deposit.getId();

        // 입금을 다른 회원 청구에 잘못 승인한다(실제 매칭 경로).
        authed(leaderToken).contentType(ContentType.JSON).body(Map.of("feeBillId", wrongBill.getId()))
                .when().post(transactionPath + "/approve")
                .then().statusCode(HttpStatus.NO_CONTENT.value());
        Long wrongPaymentId = jdbcTemplate.queryForObject(
                "SELECT id FROM payment WHERE bank_transaction_id = ?", Long.class, deposit.getId());

        // 총무가 청구의 납부 내역에서 그 납부를 먼저 취소한다 — 거래는 아직 매칭됨이다.
        authed(leaderToken).contentType(ContentType.JSON).body(Map.of("reason", "다른 회원 입금"))
                .when().post("/api/v1/leader/clubs/" + clubId + "/fee-bills/" + wrongBill.getId()
                        + "/payments/" + wrongPaymentId + "/void")
                .then().statusCode(HttpStatus.NO_CONTENT.value());
        assertThat(bankTransactionRepository.findById(deposit.getId()).orElseThrow().getMatchStatus())
                .isEqualTo(MatchStatus.MANUAL_MATCHED);

        // 수정 전에는 409(매칭된 거래의 납부 내역을 찾을 수 없습니다)로 거래가 매칭됨에 갇혔다.
        authed(leaderToken).when().post(transactionPath + "/unmatch")
                .then().statusCode(HttpStatus.NO_CONTENT.value());
        BankTransaction released = bankTransactionRepository.findById(deposit.getId()).orElseThrow();
        assertThat(released.getMatchStatus()).isEqualTo(MatchStatus.PENDING);
        assertThat(released.getMatchedFeeBillId()).isNull();
        assertThat(jdbcTemplate.queryForObject(
                "SELECT void_reason FROM payment WHERE id = ?", String.class, wrongPaymentId))
                .as("먼저 남긴 정정 사유를 '매칭취소'로 덮어쓰지 않는다").isEqualTo("다른 회원 입금");

        authed(leaderToken).contentType(ContentType.JSON).body(Map.of("feeBillId", rightBill.getId()))
                .when().post(transactionPath + "/approve")
                .then().statusCode(HttpStatus.NO_CONTENT.value());
        BankTransaction rematched = bankTransactionRepository.findById(deposit.getId()).orElseThrow();
        assertThat(rematched.getMatchStatus()).isEqualTo(MatchStatus.MANUAL_MATCHED);
        assertThat(rematched.getMatchedFeeBillId()).isEqualTo(rightBill.getId());
        assertThat(feeBillRepository.findById(rightBill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PAID);
        assertThat(feeBillRepository.findById(wrongBill.getId()).orElseThrow().getStatus()).isEqualTo(FeeStatus.PENDING);
    }

    @Test
    @DisplayName("매칭 안 된 거래(PENDING) 매칭취소 → 400")
    void unmatchPendingBadRequest() {
        BankTransaction deposit = savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        authed(leaderToken)
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + deposit.getId() + "/unmatch")
                .then().statusCode(HttpStatus.BAD_REQUEST.value());
    }

    @Test
    @DisplayName("비총무 403, 타 동아리 거래 404")
    void forbiddenForNonManagerAndNotFoundForOtherClub() {
        User outsider = userRepository.save(UserFixture.unique());
        String outsiderToken = jwtTokenProvider.createToken(outsider.getId(), outsider.getRole().name());
        BankTransaction deposit = savePendingDeposit(clubId, DEPOSIT_AMOUNT, "홍길동");

        // 비총무(동아리 비회원)는 검토 큐 조회 403.
        authed(outsiderToken)
                .when().get("/api/v1/leader/clubs/" + clubId + "/bank-transactions")
                .then().statusCode(HttpStatus.FORBIDDEN.value());

        // 타 동아리에 속한 거래를 운영하는 동아리 경로로 무시 시도 → 거래를 못 찾아 404.
        Club otherClub = clubRepository.save(ClubFixture.academic("다른동아리"));
        BankTransaction otherClubTx = savePendingDeposit(otherClub.getId(), DEPOSIT_AMOUNT, "타인");

        authed(leaderToken)
                .when().post("/api/v1/leader/clubs/" + clubId + "/bank-transactions/" + otherClubTx.getId() + "/ignore")
                .then().statusCode(HttpStatus.NOT_FOUND.value());

        // 거래는 그대로다(우리 동아리 거래만 처리).
        assertThat(bankTransactionRepository.findById(deposit.getId()).orElseThrow().getMatchStatus())
                .isEqualTo(MatchStatus.PENDING);
    }
}
