package com.duing.domain.fee;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.FeeBillFixture;
import com.duing.common.fixture.FeePolicyFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.fee.entity.BillingType;
import com.duing.domain.fee.entity.FeeBill;
import com.duing.domain.fee.entity.FeePolicy;
import com.duing.domain.fee.entity.FeeStatus;
import com.duing.domain.fee.entity.Payment;
import com.duing.domain.fee.entity.PaymentMethod;
import com.duing.domain.fee.repository.FeeBillRepository;
import com.duing.domain.fee.repository.FeePolicyRepository;
import com.duing.domain.fee.repository.PaymentRepository;
import com.duing.domain.fee.service.dto.query.BillSearchQuery;
import com.duing.domain.fee.service.dto.query.FeeBillQuery;
import com.duing.domain.fee.service.dto.query.FeeBillSummaryQuery;
import com.duing.domain.fee.service.dto.query.MyFeeSearchQuery;
import com.duing.domain.user.repository.UserRepository;
import java.time.Instant;
import java.time.LocalDate;
import java.util.List;
import java.util.Map;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

@Import(TestcontainersConfiguration.class)
@SpringBootTest
@DisplayName("FeeBill QueryDSL 동적 필터/페이지네이션")
class FeeBillQueryTest extends IntegrationTestBase {

    // 리포지토리에 넘기는 '오늘'. status 필터가 표기 축이라 마감 경과 여부로 결과가 갈리므로,
    // 아래 픽스처(2026-07 이후 회차)의 마감보다 앞선 날짜로 고정해 필터 결과를 결정적으로 만든다.
    private static final LocalDate TODAY = LocalDate.of(2026, 6, 15);

    @Autowired
    UserRepository userRepository;
    @Autowired
    ClubRepository clubRepository;
    @Autowired
    FeePolicyRepository feePolicyRepository;
    @Autowired
    FeeBillRepository feeBillRepository;
    @Autowired
    PaymentRepository paymentRepository;

    private Long clubId;
    private Long policyId;

    @BeforeEach
    void setUp() {
        Club club = clubRepository.save(ClubFixture.academic("동아리A"));
        clubId = club.getId();
        FeePolicy policy = feePolicyRepository.save(FeePolicyFixture.of(clubId, BillingType.MONTHLY, 10000L));
        policyId = policy.getId();
    }

    private Long saveUserId() {
        return userRepository.save(UserFixture.unique()).getId();
    }

    private FeeBill saveBill(Long clubIdValue, Long userId, String period, FeeStatus status) {
        return saveBill(clubIdValue, policyId, userId, period, status);
    }

    private FeeBill saveBill(Long clubIdValue, Long policyIdValue, Long userId, String period, FeeStatus status) {
        return feeBillRepository.save(FeeBillFixture.withStatus(clubIdValue, userId, policyIdValue, period, status));
    }

    /** 청구 기간을 직접 정한 청구. 같은 날 시작하는 청구끼리 유니크 인덱스에 걸리지 않게 매번 새 회원으로 만든다. */
    private FeeBill saveBillWithDates(Long clubIdValue, String start, String end) {
        return feeBillRepository.save(FeeBillFixture.withDates(
                clubIdValue, saveUserId(), policyId, LocalDate.parse(start), LocalDate.parse(end)));
    }

    private void savePayment(FeeBill bill, long amount) {
        paymentRepository.save(Payment.record(bill.getId(), amount, PaymentMethod.CASH,
                Instant.parse("2027-01-10T00:00:00Z"), bill.getUserId(), null));
    }

    private void saveVoidedPayment(FeeBill bill, long amount) {
        Payment payment = Payment.record(bill.getId(), amount, PaymentMethod.CASH,
                Instant.parse("2027-01-10T00:00:00Z"), bill.getUserId(), null);
        payment.voidPayment(bill.getUserId(), "정정", Instant.parse("2027-01-11T00:00:00Z"));
        paymentRepository.save(payment);
    }

    private Page<FeeBill> searchBetween(LocalDate from, LocalDate to) {
        return feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery(null, null, null, from, to, false), TODAY, PageRequest.of(0, 20));
    }

    private long countBetween(LocalDate from, LocalDate to) {
        return countBills(new BillSearchQuery(null, null, null, from, to, false));
    }

    /** 첫 페이지가 다 차지 않으면 PageImpl 이 건수 쿼리 결과 대신 목록 크기를 쓰므로, 크기 1 로 물어 건수 쿼리를 확인한다. */
    private long countBills(BillSearchQuery query) {
        return feeBillRepository.searchClubBills(clubId, query, TODAY, PageRequest.of(0, 1)).getTotalElements();
    }

    @Test
    @DisplayName("필터가 없으면 해당 동아리의 모든 청구를 반환한다")
    void noFilterReturnsAllClubBills() {
        Long userA = saveUserId();
        Long userB = saveUserId();
        Long userC = saveUserId();
        saveBill(clubId, userA, "2026-07", FeeStatus.PENDING);
        saveBill(clubId, userB, "2026-07", FeeStatus.PENDING);
        // 다른 동아리 청구는 제외돼야 한다
        Club other = clubRepository.save(ClubFixture.academic("동아리B"));
        saveBill(other.getId(), userC, "2026-07", FeeStatus.PENDING);

        Page<FeeBill> page = feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery(null, null, null), TODAY, PageRequest.of(0, 20));

        assertThat(page.getTotalElements()).isEqualTo(2L);
        assertThat(page.getContent()).allMatch(bill -> bill.getClubId().equals(clubId));
    }

    @Test
    @DisplayName("billingPeriod 필터로 해당 회차의 청구만 반환한다")
    void filterByBillingPeriod() {
        Long userA = saveUserId();
        Long userB = saveUserId();
        saveBill(clubId, userA, "2026-07", FeeStatus.PENDING);
        saveBill(clubId, userB, "2026-08", FeeStatus.PENDING);

        Page<FeeBill> page = feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery("2026-07", null, null), TODAY, PageRequest.of(0, 20));

        assertThat(page.getTotalElements()).isEqualTo(1L);
        assertThat(page.getContent()).allMatch(bill -> bill.getBillingPeriod().equals("2026-07"));
    }

    @Test
    @DisplayName("status 필터로 해당 상태의 청구만 반환한다")
    void filterByStatus() {
        Long userA = saveUserId();
        Long userB = saveUserId();
        saveBill(clubId, userA, "2026-07", FeeStatus.PENDING);
        saveBill(clubId, userB, "2026-07", FeeStatus.CANCELLED);

        Page<FeeBill> pending = feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery(null, FeeStatus.PENDING, null), TODAY, PageRequest.of(0, 20));
        Page<FeeBill> cancelled = feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery(null, FeeStatus.CANCELLED, null), TODAY, PageRequest.of(0, 20));

        assertThat(pending.getTotalElements()).isEqualTo(1L);
        assertThat(pending.getContent()).allMatch(bill -> bill.getStatus() == FeeStatus.PENDING);
        assertThat(cancelled.getTotalElements()).isEqualTo(1L);
        assertThat(cancelled.getContent()).allMatch(bill -> bill.getStatus() == FeeStatus.CANCELLED);
    }

    @Test
    @DisplayName("userId 필터로 해당 회원의 청구만 반환한다")
    void filterByUserId() {
        Long userA = saveUserId();
        Long userB = saveUserId();
        saveBill(clubId, userA, "2026-07", FeeStatus.PENDING);
        saveBill(clubId, userB, "2026-07", FeeStatus.PENDING);

        Page<FeeBill> page = feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery(null, null, userA), TODAY, PageRequest.of(0, 20));

        assertThat(page.getTotalElements()).isEqualTo(1L);
        assertThat(page.getContent()).allMatch(bill -> bill.getUserId().equals(userA));
    }

    @Test
    @DisplayName("여러 필터를 함께 적용하면 모두 만족하는 청구만 반환한다")
    void filterByMultipleConditions() {
        Long userA = saveUserId();
        Long userB = saveUserId();
        saveBill(clubId, userA, "2026-07", FeeStatus.PENDING);
        saveBill(clubId, userA, "2026-08", FeeStatus.PENDING);   // 회차 불일치
        saveBill(clubId, userB, "2026-07", FeeStatus.PENDING);   // 회원 불일치
        saveBill(clubId, userA, "2026-07", FeeStatus.CANCELLED); // 상태 불일치(같은 회차여도 CANCELLED 라 유니크 인덱스 제외)

        Page<FeeBill> page = feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery("2026-07", FeeStatus.PENDING, userA), TODAY, PageRequest.of(0, 20));

        assertThat(page.getTotalElements()).isEqualTo(1L);
        FeeBill only = page.getContent().get(0);
        assertThat(only.getUserId()).isEqualTo(userA);
        assertThat(only.getBillingPeriod()).isEqualTo("2026-07");
        assertThat(only.getStatus()).isEqualTo(FeeStatus.PENDING);
    }

    @Test
    @DisplayName("페이지네이션은 page/size 로 정확히 잘라 totalElements 와 hasNext 를 산출한다")
    void paginationSlicesCorrectly() {
        for (int index = 0; index < 25; index++) {
            saveBill(clubId, saveUserId(), "2026-07", FeeStatus.PENDING);
        }

        Pageable firstPage = PageRequest.of(0, 10);
        Page<FeeBill> page0 = feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery(null, null, null), TODAY, firstPage);
        Page<FeeBill> page2 = feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery(null, null, null), TODAY, PageRequest.of(2, 10));

        assertThat(page0.getTotalElements()).isEqualTo(25L);
        assertThat(page0.getContent()).hasSize(10);
        assertThat(page0.getTotalPages()).isEqualTo(3);
        assertThat(page0.hasNext()).isTrue();
        // 마지막 페이지(2)는 5건만 남고 다음 페이지 없음
        assertThat(page2.getContent()).hasSize(5);
        assertThat(page2.hasNext()).isFalse();
    }

    @Test
    @DisplayName("soft delete 된 청구는 조회에서 제외된다(@SQLRestriction 이 QueryDSL 에도 적용된다)")
    void softDeletedBillsExcluded() {
        Long userA = saveUserId();
        Long userB = saveUserId();
        saveBill(clubId, userA, "2026-07", FeeStatus.PENDING);
        FeeBill toDelete = saveBill(clubId, userB, "2026-07", FeeStatus.PENDING);
        feeBillRepository.delete(toDelete); // @SQLDelete soft delete (deleted_at = NOW())

        Page<FeeBill> clubBills = feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery(null, null, null), TODAY, PageRequest.of(0, 20));
        List<FeeBill> myBills = feeBillRepository.searchMyBills(userB, new MyFeeSearchQuery(null, null), TODAY);

        // 운영진 청구 현황·회원 본인 조회 모두 soft-delete 행을 제외해야 한다
        assertThat(clubBills.getTotalElements()).isEqualTo(1L);
        assertThat(clubBills.getContent()).allMatch(bill -> bill.getUserId().equals(userA));
        assertThat(myBills).isEmpty();
    }

    @Test
    @DisplayName("FeeBillQuery 는 저장 status 를 그대로 두고 주입한 today 기준으로 표기 상태(displayStatus)를 파생한다")
    void fromDerivesDisplayStatusFromGivenToday() {
        // 청구액 10000, 마감 2026-07-31(픽스처가 회차 말일에서 파생), 저장 status = PENDING
        FeeBill bill = saveBill(clubId, saveUserId(), "2026-07", FeeStatus.PENDING);
        LocalDate dayAfterDue = LocalDate.of(2026, 8, 1);

        FeeBillQuery unpaidAfterDue = FeeBillQuery.from(bill, 0L, dayAfterDue);
        FeeBillQuery fullyPaidAfterDue = FeeBillQuery.from(bill, 10000L, dayAfterDue);
        FeeBillQuery unpaidBeforeDue = FeeBillQuery.from(bill, 0L, LocalDate.of(2026, 7, 31));

        // 저장 축은 어떤 today 에도 건드리지 않는다
        assertThat(unpaidAfterDue.status()).isEqualTo(FeeStatus.PENDING);
        assertThat(fullyPaidAfterDue.status()).isEqualTo(FeeStatus.PENDING);
        // 표기 축만 today·납부 합계로 갈린다 — 마감 당일까지는 정상, 익일부터 연체, 완납은 최우선
        assertThat(unpaidBeforeDue.displayStatus()).isEqualTo(FeeStatus.PENDING);
        assertThat(unpaidAfterDue.displayStatus()).isEqualTo(FeeStatus.OVERDUE);
        assertThat(fullyPaidAfterDue.displayStatus()).isEqualTo(FeeStatus.PAID);
    }

    @Test
    @DisplayName("내 회비 조회는 본인 user_id 의 청구만 반환하고 clubId/status 옵션 필터로 좁힌다")
    void searchMyBillsScopesToUserAndFilters() {
        Long userA = saveUserId();
        Long userB = saveUserId();
        Club other = clubRepository.save(ClubFixture.academic("동아리B"));
        // clubB 는 별도 정책을 둬 (fee_policy_id, user_id, billing_start_date) 유니크 인덱스가 clubA 회차와 충돌하지 않게 한다.
        Long otherPolicyId = feePolicyRepository.save(
                FeePolicyFixture.of(other.getId(), BillingType.MONTHLY, 20000L)).getId();
        saveBill(clubId, userA, "2026-07", FeeStatus.PENDING);                       // 본인, clubA, PENDING
        saveBill(other.getId(), otherPolicyId, userA, "2026-07", FeeStatus.PENDING); // 본인, clubB
        saveBill(clubId, userA, "2026-08", FeeStatus.CANCELLED);                     // 본인, clubA, CANCELLED
        saveBill(clubId, userB, "2026-07", FeeStatus.PENDING);                       // 타인

        List<FeeBill> mineAll = feeBillRepository.searchMyBills(userA, new MyFeeSearchQuery(null, null), TODAY);
        List<FeeBill> mineClubA = feeBillRepository.searchMyBills(userA, new MyFeeSearchQuery(clubId, null), TODAY);
        List<FeeBill> minePending = feeBillRepository.searchMyBills(userA, new MyFeeSearchQuery(null, FeeStatus.PENDING), TODAY);

        assertThat(mineAll).hasSize(3).allMatch(bill -> bill.getUserId().equals(userA));
        assertThat(mineClubA).hasSize(2).allMatch(bill -> bill.getClubId().equals(clubId));
        assertThat(minePending).hasSize(2).allMatch(bill -> bill.getStatus() == FeeStatus.PENDING);
    }

    @ParameterizedTest(name = "{0} ~ {1} → 월 {2} · 연 {3} · 학기 {4}")
    @CsvSource(textBlock = """
            2026-09-01, 2027-02-28, true,  false, false
            2027-03-01, ,           false, true,  true
            ,           2027-02-28, true,  false, false
            2027-01-01, 2027-12-31, true,  true,  true
            2027-03-02, ,           false, false, false
            2027-01-15, 2027-03-01, false, true,  true
            ,           ,           true,  true,  true
            """)
    @DisplayName("구간에는 청구 기간 시작일이 든 청구가 잡히고, 연 회비는 그해 3월 1일에 시작한 것으로 센다")
    void periodFilterFollowsAttributionDate(
            LocalDate from, LocalDate to, boolean monthlyIncluded, boolean yearlyIncluded, boolean semesterIncluded
    ) {
        Map<Long, Boolean> expectedByBillId = Map.of(
                saveBillWithDates(clubId, "2027-01-01", "2027-01-31").getId(), monthlyIncluded,
                saveBillWithDates(clubId, "2027-01-01", "2027-12-31").getId(), yearlyIncluded,
                saveBillWithDates(clubId, "2027-03-01", "2027-08-31").getId(), semesterIncluded);
        List<Long> expectedBillIds = expectedByBillId.keySet().stream().filter(expectedByBillId::get).toList();

        Page<FeeBill> page = searchBetween(from, to);
        long summaryBillCount = feeBillRepository.summarizeBills(
                clubId, new FeeBillSummaryQuery(null, null, from, to), TODAY).billCount();

        assertThat(page.getContent()).extracting(FeeBill::getId).containsExactlyInAnyOrderElementsOf(expectedBillIds);
        assertThat(countBetween(from, to)).isEqualTo(expectedBillIds.size());
        assertThat(summaryBillCount).isEqualTo(expectedBillIds.size());
    }

    @ParameterizedTest(name = "{0} 기준 → 전날까지 {1}건 · 그날부터 {2}건")
    @CsvSource({
            "2027-01-01, 1, 6",
            "2027-01-02, 2, 5",
            "2027-02-28, 3, 4",
            "2027-03-01, 3, 4",
            "2027-03-02, 5, 2",
            "2027-09-01, 5, 2"
    })
    @DisplayName("어느 날짜로 잘라도 \"전날까지\"와 \"그날부터\"의 건수 합이 전체와 같다")
    void splittingAtAnyDateLosesNoBill(LocalDate splitDate, long expectedBefore, long expectedAfter) {
        saveBillWithDates(clubId, "2026-01-01", "2026-12-31"); // 전년도 연 회비
        saveBillWithDates(clubId, "2027-01-01", "2027-01-31");
        saveBillWithDates(clubId, "2027-02-01", "2027-02-28");
        saveBillWithDates(clubId, "2027-01-01", "2027-12-31"); // 그해 연 회비
        saveBillWithDates(clubId, "2027-03-01", "2027-08-31");
        saveBillWithDates(clubId, "2027-09-01", "2028-02-29");
        saveBillWithDates(clubId, "2028-01-01", "2028-12-31"); // 이듬해 연 회비

        long before = countBetween(null, splitDate.minusDays(1));
        long after = countBetween(splitDate, null);

        assertThat(before).isEqualTo(expectedBefore);
        assertThat(after).isEqualTo(expectedAfter);
        assertThat(before + after).isEqualTo(countBetween(null, null));
    }

    @ParameterizedTest(name = "{0} ~ {1} → 미수금 {2}")
    @CsvSource(textBlock = """
            2026-09-01, 2027-02-28, 9000
            2027-03-01, ,           14000
            2027-01-15, 2027-03-01, 14000
            2027-03-02, ,           0
            ,           ,           23000
            """)
    @DisplayName("구간 요약의 미수금은 같은 구간 목록의 잔액 합과 같다")
    void summaryOutstandingEqualsListedRemaining(LocalDate from, LocalDate to, long expectedOutstanding) {
        // 청구액은 모두 10000. 납부액을 달리해 어느 한 쿼리만 다른 청구를 세면 금액이 어긋나게 한다.
        FeeBill monthly = saveBillWithDates(clubId, "2027-01-01", "2027-01-31");
        FeeBill yearly = saveBillWithDates(clubId, "2027-01-01", "2027-12-31");
        FeeBill semester = saveBillWithDates(clubId, "2027-03-01", "2027-08-31");
        Map<Long, Long> paidByBillId = Map.of(monthly.getId(), 1000L, yearly.getId(), 2000L, semester.getId(), 4000L);
        savePayment(monthly, 1000L);
        savePayment(yearly, 2000L);
        savePayment(semester, 4000L);
        // 취소된 청구와 정정된 납부는 어느 구간에서도 미수금을 바꾸지 않는다.
        FeeBill cancelled = saveBillWithDates(clubId, "2027-03-01", "2027-08-31");
        cancelled.cancel();
        feeBillRepository.save(cancelled);
        saveVoidedPayment(semester, 500L);

        FeeBillSummaryQuery summaryQuery = new FeeBillSummaryQuery(null, null, from, to);
        long summaryOutstanding = feeBillRepository.summarizeBills(clubId, summaryQuery, TODAY).totalBilled()
                - feeBillRepository.sumActivePaid(clubId, summaryQuery);
        long listedRemaining = searchBetween(from, to).getContent().stream()
                .filter(bill -> bill.getStatus() != FeeStatus.CANCELLED)
                .mapToLong(bill -> bill.remainingAfter(paidByBillId.get(bill.getId())))
                .sum();

        assertThat(summaryOutstanding).isEqualTo(expectedOutstanding);
        assertThat(listedRemaining).isEqualTo(expectedOutstanding);
    }

    @Test
    @DisplayName("기간으로 걸러도 다른 동아리의 연 회비·학기 회비와 납부액은 섞이지 않는다")
    void periodFilterStaysWithinClub() {
        FeeBill ownYearly = saveBillWithDates(clubId, "2027-01-01", "2027-12-31");
        savePayment(ownYearly, 3000L);
        Long otherClubId = clubRepository.save(ClubFixture.academic("동아리B")).getId();
        savePayment(saveBillWithDates(otherClubId, "2027-01-01", "2027-12-31"), 5000L);
        savePayment(saveBillWithDates(otherClubId, "2027-03-01", "2027-08-31"), 5000L);

        // 연 회비를 OR 로 더하는 구간이라 동아리 조건과 묶이는 순서가 틀리면 여기서 샌다.
        LocalDate semesterStart = LocalDate.of(2027, 3, 1);
        FeeBillSummaryQuery summaryQuery = new FeeBillSummaryQuery(null, null, semesterStart, null);

        assertThat(searchBetween(semesterStart, null).getContent())
                .extracting(FeeBill::getId).containsExactly(ownYearly.getId());
        assertThat(feeBillRepository.summarizeBills(clubId, summaryQuery, TODAY).billCount()).isEqualTo(1L);
        assertThat(feeBillRepository.sumActivePaid(clubId, summaryQuery)).isEqualTo(3000L);
    }

    @Test
    @DisplayName("미납만 보기는 대기·부분 납부·연체 청구만 반환하고, 상태 필터와 함께면 둘 다 만족하는 청구만 반환한다")
    void unpaidOnlyReturnsUnpaidRemainder() {
        for (FeeStatus status : FeeStatus.values()) {
            FeeBill bill = FeeBillFixture.withStatus(clubId, saveUserId(), policyId, "2026-07", status);
            bill.updateStatus(status);
            feeBillRepository.save(bill);
        }

        assertThat(searchUnpaidOnly(null)).extracting(FeeBill::getStatus)
                .containsExactlyInAnyOrder(FeeStatus.PENDING, FeeStatus.PARTIAL_PAID, FeeStatus.OVERDUE);
        assertThat(searchUnpaidOnly(FeeStatus.PARTIAL_PAID)).extracting(FeeBill::getStatus)
                .containsExactly(FeeStatus.PARTIAL_PAID);
        assertThat(searchUnpaidOnly(FeeStatus.PAID)).isEmpty();
        assertThat(countBills(new BillSearchQuery(null, null, null, null, null, true))).isEqualTo(3L);
    }

    @Test
    @DisplayName("연체 필터와 미납만 보기를 함께 쓰면 마감이 지난 납부대기 청구도 나온다")
    void overdueFilterWithUnpaidOnlyReturnsPastDuePendingBill() {
        FeeBill pastDuePending = saveBill(clubId, saveUserId(), "2026-05", FeeStatus.PENDING); // 마감 2026-05-31 < TODAY
        saveBill(clubId, saveUserId(), "2026-07", FeeStatus.PENDING);

        assertThat(searchUnpaidOnly(FeeStatus.OVERDUE)).extracting(FeeBill::getId)
                .containsExactly(pastDuePending.getId());
    }

    private Page<FeeBill> searchUnpaidOnly(FeeStatus status) {
        return feeBillRepository.searchClubBills(
                clubId, new BillSearchQuery(null, status, null, null, null, true), TODAY, PageRequest.of(0, 20));
    }
}
