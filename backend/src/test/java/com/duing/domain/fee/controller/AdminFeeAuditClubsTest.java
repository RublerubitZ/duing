package com.duing.domain.fee.controller;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubaudit.entity.ClubAuditEvent;
import com.duing.domain.clubaudit.entity.ClubAuditEventType;
import com.duing.domain.clubaudit.repository.ClubAuditEventRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.fee.entity.BillingType;
import com.duing.domain.fee.entity.FeeBill;
import com.duing.domain.fee.entity.FeePolicy;
import com.duing.domain.fee.entity.FeeStatus;
import com.duing.domain.fee.entity.FeeTargetType;
import com.duing.domain.fee.entity.Payment;
import com.duing.domain.fee.entity.PaymentMethod;
import com.duing.domain.fee.repository.FeeBillRepository;
import com.duing.domain.fee.repository.FeePolicyRepository;
import com.duing.domain.fee.repository.PaymentRepository;
import com.duing.domain.fee.service.AdminFeeAuditQueryService;
import com.duing.domain.fee.service.dto.query.AdminFeeClubSort;
import com.duing.domain.fee.service.dto.query.AdminFeePeriod;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import com.duing.domain.user.service.UserService;
import com.duing.global.auth.JwtTokenProvider;
import io.restassured.RestAssured;
import io.restassured.path.json.JsonPath;
import jakarta.persistence.EntityManagerFactory;
import java.sql.Timestamp;
import java.time.LocalDate;
import java.time.Instant;
import java.time.ZoneId;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.hibernate.SessionFactory;
import org.hibernate.stat.Statistics;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.CsvSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.PageRequest;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;

/**
 * 총동연 회비 감사 목록·대시보드·상세 KPI 검증.
 *
 * <p>날짜는 오늘 기준 상대값이다 — 절대 날짜를 박으면 그 날이 지나는 순간 CI 가 깨진다.
 * 조회 기간을 직접 넘기고 마감일 파생값을 보지 않는 학기 경계 테스트만 절대 날짜를 쓴다.
 * 연체 판정은 저장된 status 가 아니라 마감일 파생이라, 연체 케이스도 status 는 PENDING 인 채로 시드한다
 * (OverdueBillJob 이 돌지 않은 상태를 그대로 재현).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class AdminFeeAuditClubsTest extends IntegrationTestBase {

    private static final String LIST_PATH = "/api/v1/admin/fees";
    private static final String DASHBOARD_PATH = "/api/v1/admin/fees/dashboard";
    private static final String DETAIL_PATH = "/api/v1/admin/fees/{clubId}";
    private static final ZoneId SEOUL = ZoneId.of("Asia/Seoul");

    @LocalServerPort int port;

    @Autowired UserRepository userRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired FeePolicyRepository feePolicyRepository;
    @Autowired FeeBillRepository feeBillRepository;
    @Autowired PaymentRepository paymentRepository;
    @Autowired ClubAuditEventRepository clubAuditEventRepository;
    @Autowired JwtTokenProvider jwtTokenProvider;
    @Autowired JdbcTemplate jdbcTemplate;
    @Autowired UserService userService;
    @Autowired AdminFeeAuditQueryService adminFeeAuditQueryService;
    @Autowired EntityManagerFactory entityManagerFactory;

    private String adminToken;
    private String studentToken;
    private Long adminUserId;

    private Long alphaClubId;
    private Long betaClubId;

    @BeforeEach
    void setUp() {
        RestAssured.port = port;

        User adminUser = userRepository.save(UserFixture.admin());
        User studentUser = userRepository.save(UserFixture.unique());
        adminUserId = adminUser.getId();
        adminToken = tokenOf(adminUser);
        studentToken = tokenOf(studentUser);

        LocalDate today = LocalDate.now(SEOUL);

        // 알파: 정책 1개(활성) + 회원 2명. 청구 3건 중 1건 취소, 납부 2건 중 1건 정정.
        Club alphaClub = activeClub("감사알파동아리");
        alphaClubId = alphaClub.getId();
        User alphaMember = userRepository.save(UserFixture.unique());
        User alphaUnpaidMember = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.asLeader(alphaClub, alphaMember));
        clubMemberRepository.save(ClubMember.asMember(alphaClub, alphaUnpaidMember));
        // 탈퇴 회원은 회원 수·미납 인원 어디에도 섞이면 안 된다 — 서비스 경로(withdraw)로 탈퇴시켜 멤버십 soft-delete 를 함께 탄다.
        User alphaWithdrawnMember = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.asMember(alphaClub, alphaWithdrawnMember));
        userService.withdraw(alphaWithdrawnMember.getId());

        Long alphaPolicyId = saveActivePolicy(alphaClubId);
        FeeBill paidBill = saveBill(alphaClubId, alphaMember.getId(), alphaPolicyId, 10_000L,
                today.minusDays(40), today.minusDays(10), FeeStatus.PAID);
        FeeBill unpaidBill = saveBill(alphaClubId, alphaUnpaidMember.getId(), alphaPolicyId, 20_000L,
                today.minusDays(40), today.plusDays(10), FeeStatus.PENDING);
        saveBill(alphaClubId, alphaMember.getId(), alphaPolicyId, 5_000L,
                today.minusDays(70), today.minusDays(40), FeeStatus.CANCELLED);
        saveActivePayment(paidBill.getId(), 10_000L, alphaMember.getId());
        saveVoidedPayment(unpaidBill.getId(), 20_000L, alphaUnpaidMember.getId());

        // 베타: 활성 정책 없음(비활성 정책만) + 회원 1명이 미납 청구 2건 — 하나는 마감 경과.
        Club betaClub = activeClub("감사베타동아리");
        betaClubId = betaClub.getId();
        User betaMember = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.asLeader(betaClub, betaMember));

        Long betaPolicyId = saveInactivePolicy(betaClubId);
        saveBill(betaClubId, betaMember.getId(), betaPolicyId, 10_000L,
                today.minusDays(60), today.minusDays(1), FeeStatus.PENDING);
        saveBill(betaClubId, betaMember.getId(), betaPolicyId, 10_000L,
                today.minusDays(30), today.plusDays(5), FeeStatus.PENDING);
    }

    @Test
    @DisplayName("회비 감사 목록은 비로그인 401·학생 403 이고 총동연만 200 으로 조회한다")
    void feeAuditListRequiresAdminRole() {
        RestAssured.given()
                .when().get(LIST_PATH)
                .then().statusCode(HttpStatus.UNAUTHORIZED.value());

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + studentToken)
                .when().get(LIST_PATH)
                .then().statusCode(HttpStatus.FORBIDDEN.value());

        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get(LIST_PATH)
                .then().statusCode(HttpStatus.OK.value());
    }

    @Test
    @DisplayName("목록 집계는 취소된 청구와 정정된 납부를 빼고 미수금을 계산한다")
    void listAggregationExcludesCancelledBillsAndVoidedPayments() {
        JsonPath response = searchClubs("q", "감사알파동아리");

        assertThat(response.getList("data.content")).hasSize(1);
        assertThat(response.getLong("data.content[0].clubId")).isEqualTo(alphaClubId);
        assertThat(response.getString("data.content[0].clubStatus")).isEqualTo("ACTIVE");
        assertThat(response.getBoolean("data.content[0].feeUsing")).isTrue();
        assertThat(response.getLong("data.content[0].activePolicyCount")).isEqualTo(1L);
        assertThat(response.getLong("data.content[0].memberCount")).isEqualTo(2L);
        // 취소 청구 5,000 은 건수·금액 모두에서 빠진다.
        assertThat(response.getLong("data.content[0].billCount")).isEqualTo(2L);
        assertThat(response.getLong("data.content[0].totalBilled")).isEqualTo(30_000L);
        // 정정된 납부 20,000 은 수납액에서 빠진다.
        assertThat(response.getLong("data.content[0].totalPaid")).isEqualTo(10_000L);
        assertThat(response.getLong("data.content[0].outstanding")).isEqualTo(20_000L);
        assertThat(response.getString("data.content[0].lastPaidAt")).isNotNull();
    }

    @Test
    @DisplayName("동아리명 검색어의 앞뒤 공백은 매칭을 막지 않는다")
    void clubSearchIgnoresSurroundingWhitespace() {
        JsonPath response = searchClubs("q", "  감사알파동아리  ");

        assertThat(response.getList("data.content.clubId", Long.class)).containsExactly(alphaClubId);
    }

    @Test
    @DisplayName("한 회원이 미납 청구를 여러 건 가지고 있어도 미납 인원은 1명으로 집계된다")
    void unpaidMemberCountIsDistinctByMember() {
        JsonPath response = searchClubs("q", "감사베타동아리");

        assertThat(response.getLong("data.content[0].billCount")).isEqualTo(2L);
        assertThat(response.getLong("data.content[0].unpaidMemberCount")).isEqualTo(1L);
        // 활성 정책은 없지만 청구 이력이 있어 회비 사용 동아리로 판정된다.
        assertThat(response.getLong("data.content[0].activePolicyCount")).isZero();
        assertThat(response.getBoolean("data.content[0].feeUsing")).isTrue();
    }

    @Test
    @DisplayName("기간은 청구 기간 시작일 기준이라, 오늘 발행했어도 시작일이 구간보다 앞선 청구는 집계에서 빠진다")
    void periodFilterCutsBillsByBillingStartDate() {
        LocalDate laterStartDate = LocalDate.now(SEOUL).minusDays(30);

        JsonPath fromNextDay = searchClubs("q", "감사베타동아리", "from", laterStartDate.plusDays(1).toString());
        assertThat(fromNextDay.getLong("data.content[0].billCount")).isZero();
        assertThat(fromNextDay.getLong("data.content[0].totalBilled")).isZero();
        assertThat(fromNextDay.getLong("data.content[0].unpaidMemberCount")).isZero();

        JsonPath fromStartDate = searchClubs("q", "감사베타동아리", "from", laterStartDate.toString());
        assertThat(fromStartDate.getLong("data.content[0].billCount")).isEqualTo(1L);
        assertThat(fromStartDate.getLong("data.content[0].totalBilled")).isEqualTo(10_000L);
        assertThat(fromStartDate.getLong("data.content[0].unpaidMemberCount")).isEqualTo(1L);
    }

    @Test
    @DisplayName("2월 20일에 발행한 3월 1일 시작 청구는 목록·현황·상세·정책·청구 탭 모두에서 1학기에 들고 전년도 2학기에는 없다")
    void billIssuedBeforeSemesterBelongsToSemesterItStartsIn() {
        // 전체 현황은 모든 동아리를 합산하므로, 다른 시드 청구가 언제 돌려도 앞 학기에 남도록 다음 해 3/1 로 잡는다.
        LocalDate semesterStart = LocalDate.of(LocalDate.now(SEOUL).getYear() + 1, 3, 1);
        Club semesterClub = activeClub("감사학기동아리");
        Long clubId = semesterClub.getId();
        User member = userRepository.save(UserFixture.unique());
        clubMemberRepository.save(ClubMember.asLeader(semesterClub, member));
        FeeBill semesterBill = saveBill(clubId, member.getId(), saveActivePolicy(clubId), 50_000L,
                semesterStart, semesterStart.plusMonths(6).minusDays(1), semesterStart.plusDays(30),
                FeeStatus.PARTIAL_PAID);
        saveActivePayment(semesterBill.getId(), 20_000L, member.getId());
        markIssuedOn(semesterBill.getId(), semesterStart.withMonth(2).withDayOfMonth(20));

        String thisSemester = "from=" + semesterStart;
        assertThat(billCountsByScreen(clubId, thisSemester))
                .allSatisfy((screen, billCount) -> assertThat(billCount).as(screen).isEqualTo(1L));
        assertClubAmounts(clubId, thisSemester, 50_000L, 20_000L, 1L);
        JsonPath dashboard = fetch(DASHBOARD_PATH + "?" + thisSemester);
        assertThat(dashboard.getLong("data.totalBilled")).isEqualTo(50_000L);
        assertThat(dashboard.getLong("data.totalPaid")).isEqualTo(20_000L);
        assertThat(dashboard.getLong("data.totalOutstanding")).isEqualTo(30_000L);

        String untilPreviousSemester = "to=" + semesterStart.minusDays(1);
        assertThat(billCountsByScreen(clubId, untilPreviousSemester))
                .allSatisfy((screen, billCount) -> assertThat(billCount).as(screen).isZero());
        assertClubAmounts(clubId, untilPreviousSemester, 0L, 0L, 0L);
        // 남는 것은 알파·베타 시드뿐이다(dashboardSumsEveryClub 과 같은 합계).
        JsonPath previousDashboard = fetch(DASHBOARD_PATH + "?" + untilPreviousSemester);
        assertThat(previousDashboard.getLong("data.totalBilled")).isEqualTo(50_000L);
        assertThat(previousDashboard.getLong("data.totalPaid")).isEqualTo(10_000L);
        assertThat(previousDashboard.getLong("data.totalOutstanding")).isEqualTo(40_000L);
    }

    @ParameterizedTest(name = "{0} → {1}건")
    @CsvSource({
            "page=0, 4", // 기간 없음
            "from=2026-09-01&to=2027-02-28, 1",
            "from=2027-03-01&to=2027-08-31, 2",
            "from=2027-09-01&to=2028-02-29, 1",
            "to=2027-02-28, 1",
            "from=2027-03-01, 3",
            "from=2027-01-15&to=2027-03-01, 2"
    })
    @DisplayName("같은 기간이면 목록·상세·정책 합계·청구 탭의 청구 건수가 서로 같다")
    void everyScreenCountsSameBillsForSamePeriod(String period, long expectedBillCount) {
        Club semesterClub = activeClub("감사학기동아리");
        Long clubId = semesterClub.getId();
        Long memberId = userRepository.save(UserFixture.unique()).getId();
        Long monthlyPolicyId = saveActivePolicy(clubId);
        Long semesterPolicyId = saveActivePolicy(clubId);
        Long yearlyPolicyId = saveActivePolicy(clubId);
        saveBillWithPeriod(clubId, memberId, monthlyPolicyId, "2027-01-01", "2027-01-31", FeeStatus.PENDING);
        saveBillWithPeriod(clubId, memberId, yearlyPolicyId, "2027-01-01", "2027-12-31", FeeStatus.PENDING);
        saveBillWithPeriod(clubId, memberId, semesterPolicyId, "2027-03-01", "2027-08-31", FeeStatus.PAID);
        saveBillWithPeriod(clubId, memberId, semesterPolicyId, "2027-09-01", "2028-02-29", FeeStatus.PENDING);
        saveBillWithPeriod(clubId, memberId, monthlyPolicyId, "2027-03-01", "2027-03-31", FeeStatus.CANCELLED);

        assertThat(billCountsByScreen(clubId, period))
                .allSatisfy((screen, billCount) -> assertThat(billCount).as(screen).isEqualTo(expectedBillCount));
    }

    @ParameterizedTest(name = "{0} → {1}건")
    @CsvSource({
            "from=2026-09-01&to=2027-02-28, 0",
            "from=2027-03-01&to=2027-08-31, 1",
            "from=2027-09-01&to=2028-02-29, 0"
    })
    @DisplayName("연 회비 청구와 그 납부액은 그해 1학기에만 들고 앞뒤 2학기에는 없다")
    void yearlyBillBelongsOnlyToFirstSemester(String period, long expectedBillCount) {
        Club yearlyClub = activeClub("감사연회비동아리");
        Long clubId = yearlyClub.getId();
        Long memberId = userRepository.save(UserFixture.unique()).getId();
        FeeBill yearlyBill = saveBillWithPeriod(clubId, memberId, saveActivePolicy(clubId),
                "2027-01-01", "2027-12-31", FeeStatus.PARTIAL_PAID);
        saveActivePayment(yearlyBill.getId(), 4_000L, memberId);

        assertThat(billCountsByScreen(clubId, period))
                .allSatisfy((screen, billCount) -> assertThat(billCount).as(screen).isEqualTo(expectedBillCount));
        assertClubAmounts(clubId, period,
                expectedBillCount * 10_000L, expectedBillCount * 4_000L, expectedBillCount);
    }

    @Test
    @DisplayName("상세 진입은 열람 감사를 1건 남기고, 마감이 지난 PENDING 청구를 연체로 분류한다")
    void clubDetailRecordsViewAuditAndDerivesOverdueFromDueDate() {
        JsonPath response = RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get(DETAIL_PATH, betaClubId)
                .then().statusCode(HttpStatus.OK.value())
                .extract().jsonPath();

        assertThat(response.getLong("data.clubId")).isEqualTo(betaClubId);
        assertThat(response.getLong("data.memberCount")).isEqualTo(1L);
        assertThat(response.getLong("data.billCount")).isEqualTo(2L);
        assertThat(response.getLong("data.paidCount")).isZero();
        // 마감 전 1건은 미납, 마감이 지난 1건은 연체 — 저장된 status 는 둘 다 PENDING 이다.
        assertThat(response.getLong("data.unpaidCount")).isEqualTo(1L);
        assertThat(response.getLong("data.overdueCount")).isEqualTo(1L);
        assertThat(response.getLong("data.cancelledCount")).isZero();
        assertThat(response.getLong("data.outstanding")).isEqualTo(20_000L);
        assertThat(response.getDouble("data.collectionRate")).isZero();
        assertThat(response.getBoolean("data.bankMatchingActive")).isFalse();
        assertThat(feeBillRepository.findAll())
                .as("연체 분류는 파생 계산이라 DB status 를 바꾸지 않는다")
                .allMatch(bill -> bill.getStatus() != FeeStatus.OVERDUE);

        List<ClubAuditEvent> viewEvents = clubAuditEventRepository.findAll().stream()
                .filter(event -> event.getEventType() == ClubAuditEventType.FEE_ADMIN_DETAIL_VIEWED)
                .toList();
        assertThat(viewEvents).hasSize(1);
        assertThat(viewEvents.getFirst().getClubId()).isEqualTo(betaClubId);
        assertThat(viewEvents.getFirst().getActorUserId()).isEqualTo(adminUserId);
    }

    @Test
    @DisplayName("전체 현황은 두 동아리 합계와 수납률을 반환한다")
    void dashboardSumsEveryClub() {
        JsonPath response = RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get(DASHBOARD_PATH)
                .then().statusCode(HttpStatus.OK.value())
                .extract().jsonPath();

        assertThat(response.getLong("data.clubCount")).isEqualTo(2L);
        assertThat(response.getLong("data.feeUsingClubCount")).isEqualTo(2L);
        assertThat(response.getLong("data.totalBilled")).isEqualTo(50_000L);
        assertThat(response.getLong("data.totalPaid")).isEqualTo(10_000L);
        assertThat(response.getLong("data.totalOutstanding")).isEqualTo(40_000L);
        assertThat(response.getDouble("data.collectionRate")).isEqualTo(20.0);
    }

    @Test
    @DisplayName("활성 정책 없이 지난 학기 미납만 남은 동아리는 이번 학기로 조회해도 회비 사용 동아리로 남는다")
    void clubWithOnlyPastUnpaidBillsStaysFeeUsing() {
        Long unusedClubId = activeClub("감사미사용동아리").getId();
        // 시드 청구는 모두 오늘보다 앞서 시작했다.
        String thisSemester = "from=" + LocalDate.now(SEOUL);

        JsonPath usingClubs = fetch(LIST_PATH + "?usage=USING&" + thisSemester);
        String betaRow = "data.content.find { it.clubId == " + betaClubId + " }";
        assertThat(usingClubs.getList("data.content.clubId", Long.class))
                .containsExactlyInAnyOrder(alphaClubId, betaClubId);
        assertThat(usingClubs.getBoolean(betaRow + ".feeUsing")).isTrue();
        assertThat(usingClubs.getLong(betaRow + ".activePolicyCount")).isZero();
        assertThat(usingClubs.getLong(betaRow + ".billCount")).isZero();

        assertThat(fetch(LIST_PATH + "?usage=NOT_USING&" + thisSemester).getList("data.content.clubId", Long.class))
                .containsExactly(unusedClubId);

        JsonPath dashboard = fetch(DASHBOARD_PATH + "?" + thisSemester);
        assertThat(dashboard.getLong("data.clubCount")).isEqualTo(3L);
        assertThat(dashboard.getLong("data.feeUsingClubCount")).isEqualTo(2L);
    }

    @Test
    @DisplayName("지난 학기에만 납부한 동아리의 최근 납부 시각과 그 정렬은 이번 학기로 조회해도 그대로다")
    void lastPaidAtIgnoresPeriod() {
        LocalDate today = LocalDate.now(SEOUL);
        // 시드보다 늦게 납부한 동아리 — id 순서로만 정렬되면 맨 뒤로 간다.
        Club recentlyPaidClub = activeClub("감사최근납부동아리");
        Long memberId = userRepository.save(UserFixture.unique()).getId();
        FeeBill pastBill = saveBill(recentlyPaidClub.getId(), memberId, saveInactivePolicy(recentlyPaidClub.getId()),
                10_000L, today.minusDays(40), today.minusDays(10), FeeStatus.PAID);
        saveActivePayment(pastBill.getId(), 10_000L, memberId);

        JsonPath allTime = fetch(LIST_PATH + "?sort=RECENT_PAYMENT");
        JsonPath thisSemester = fetch(LIST_PATH + "?sort=RECENT_PAYMENT&from=" + today);

        assertThat(thisSemester.getList("data.content.clubId", Long.class))
                .containsExactly(recentlyPaidClub.getId(), alphaClubId, betaClubId);
        assertThat(thisSemester.getList("data.content.lastPaidAt", String.class))
                .isEqualTo(allTime.getList("data.content.lastPaidAt", String.class));
        assertThat(thisSemester.getString("data.content[0].lastPaidAt")).isNotNull();
        // 수납액은 고른 기간을 따른다.
        assertThat(thisSemester.getList("data.content.totalPaid", Long.class)).containsOnly(0L);
    }

    @Test
    @DisplayName("전체 기간 미수금은 어떤 기간으로 조회해도 같고, 기간이 없으면 미수금과 같다")
    void totalOutstandingAllTimeIgnoresPeriod() {
        LocalDate today = LocalDate.now(SEOUL);
        assertOutstanding("page=0", 40_000L, 20_000L, 20_000L);
        assertOutstanding("from=" + today, 0L, 0L, 0L);
        assertOutstanding("from=" + today.minusDays(35), 10_000L, 0L, 10_000L);
        assertOutstanding("to=" + today.minusDays(35), 30_000L, 20_000L, 10_000L);
    }

    @Test
    @DisplayName("전체 이력 집계는 기간을 고른 요청에서만 두 번 더 조회하고, 동아리가 늘어도 쿼리 수는 같다")
    void allTimeAggregationQueryCountIsConstant() {
        PageRequest firstPage = PageRequest.of(0, 20);
        Consumer<AdminFeePeriod> list = period -> adminFeeAuditQueryService
                .searchClubs(null, null, period, AdminFeeClubSort.OUTSTANDING, firstPage);
        Consumer<AdminFeePeriod> dashboard = adminFeeAuditQueryService::getDashboard;
        Consumer<AdminFeePeriod> detail = period -> adminFeeAuditQueryService
                .getClubDetail(betaClubId, period, adminUserId);
        AdminFeePeriod allTime = AdminFeePeriod.of(null, null);
        AdminFeePeriod thisSemester = AdminFeePeriod.of(LocalDate.now(SEOUL), null);

        long listQueries = countQueries(list, allTime);
        assertThat(listQueries).as("목록: 집계 6개 + 동아리").isEqualTo(7L);
        assertThat(countQueries(list, thisSemester)).as("목록").isEqualTo(listQueries + 2);
        assertThat(countQueries(dashboard, thisSemester)).as("현황")
                .isEqualTo(countQueries(dashboard, allTime) + 2);
        assertThat(countQueries(detail, thisSemester)).as("상세")
                .isEqualTo(countQueries(detail, allTime) + 2);

        activeClub("감사추가동아리1");
        activeClub("감사추가동아리2");
        assertThat(countQueries(list, thisSemester)).as("동아리가 늘어난 목록").isEqualTo(listQueries + 2);
    }

    @Test
    @DisplayName("존재하지 않는 동아리의 상세를 조회하면 404 이고 열람 감사도 남지 않는다")
    void missingClubDetailReturnsNotFound() {
        RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get(DETAIL_PATH, 999_999L)
                .then().statusCode(HttpStatus.NOT_FOUND.value());

        assertThat(clubAuditEventRepository.findAll()).isEmpty();
    }

    private JsonPath searchClubs(String... queryParams) {
        var request = RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken);
        for (int index = 0; index < queryParams.length; index += 2) {
            request = request.queryParam(queryParams[index], queryParams[index + 1]);
        }
        return request.when().get(LIST_PATH)
                .then().statusCode(HttpStatus.OK.value())
                .extract().jsonPath();
    }

    private JsonPath fetch(String pathWithQuery) {
        return RestAssured.given()
                .header(HttpHeaders.AUTHORIZATION, "Bearer " + adminToken)
                .when().get(pathWithQuery)
                .then().statusCode(HttpStatus.OK.value())
                .extract().jsonPath();
    }

    /** 같은 기간에 화면마다 센 청구 건수. 상세 KPI 와 청구 탭은 취소 청구를 함께 세므로 빼서 맞춘다. */
    private Map<String, Long> billCountsByScreen(Long clubId, String period) {
        String clubPath = LIST_PATH + "/" + clubId;
        JsonPath detail = fetch(clubPath + "?" + period);
        // PageImpl 은 덜 찬 첫 쪽에서 건수 쿼리 결과를 버린다 — 한 쪽을 1건으로 채워야 건수 쿼리가 검증된다.
        String singleRowPage = clubPath + "/bills?size=1&" + period;
        return Map.of(
                "목록", fetch(LIST_PATH + "?" + period)
                        .getLong("data.content.find { it.clubId == " + clubId + " }.billCount"),
                "상세", detail.getLong("data.billCount") - detail.getLong("data.cancelledCount"),
                "정책 합계", fetch(clubPath + "/policies?" + period).getLong("data.billCount.sum()"),
                "청구 탭 행", (long) fetch(clubPath + "/bills?" + period)
                        .getList("data.content.findAll { it.status != 'CANCELLED' }").size(),
                "청구 탭 전체 건수", fetch(singleRowPage).getLong("data.totalElements")
                        - fetch(singleRowPage + "&filter=CANCELLED").getLong("data.totalElements"));
    }

    /** 목록과 상세가 같은 금액을 보이는지까지 함께 본다. 미납 인원은 목록에만 있다. */
    private void assertClubAmounts(Long clubId, String period, long totalBilled, long totalPaid,
                                   long unpaidMemberCount) {
        String listRow = "data.content.find { it.clubId == " + clubId + " }";
        JsonPath list = fetch(LIST_PATH + "?" + period);
        assertThat(list.getLong(listRow + ".totalBilled")).isEqualTo(totalBilled);
        assertThat(list.getLong(listRow + ".totalPaid")).isEqualTo(totalPaid);
        assertThat(list.getLong(listRow + ".outstanding")).isEqualTo(totalBilled - totalPaid);
        assertThat(list.getLong(listRow + ".unpaidMemberCount")).isEqualTo(unpaidMemberCount);

        JsonPath detail = fetch(LIST_PATH + "/" + clubId + "?" + period);
        assertThat(detail.getLong("data.totalBilled")).isEqualTo(totalBilled);
        assertThat(detail.getLong("data.totalPaid")).isEqualTo(totalPaid);
        assertThat(detail.getLong("data.outstanding")).isEqualTo(totalBilled - totalPaid);
    }

    /** 시드 동아리는 알파·베타뿐이라 현황의 기대값은 두 동아리의 합이다. */
    private void assertOutstanding(String period, long dashboardOutstanding, long alphaOutstanding,
                                   long betaOutstanding) {
        JsonPath dashboard = fetch(DASHBOARD_PATH + "?" + period);
        assertThat(dashboard.getLong("data.totalOutstanding")).as("현황 " + period).isEqualTo(dashboardOutstanding);
        assertThat(dashboard.getLong("data.totalOutstandingAllTime")).as("현황 " + period).isEqualTo(40_000L);

        JsonPath list = fetch(LIST_PATH + "?" + period);
        Map.of(alphaClubId, alphaOutstanding, betaClubId, betaOutstanding).forEach((clubId, outstanding) -> {
            String listRow = "data.content.find { it.clubId == " + clubId + " }";
            assertThat(list.getLong(listRow + ".outstanding")).as("목록 " + period).isEqualTo(outstanding);
            assertThat(list.getLong(listRow + ".totalOutstandingAllTime")).as("목록 " + period).isEqualTo(20_000L);

            JsonPath detail = fetch(LIST_PATH + "/" + clubId + "?" + period);
            assertThat(detail.getLong("data.outstanding")).as("상세 " + period).isEqualTo(outstanding);
            assertThat(detail.getLong("data.totalOutstandingAllTime")).as("상세 " + period).isEqualTo(20_000L);
        });
    }

    /** HTTP 로 부르면 인증 쿼리가 통계에 섞여 서비스를 직접 부른다. */
    private long countQueries(Consumer<AdminFeePeriod> request, AdminFeePeriod period) {
        Statistics statistics = entityManagerFactory.unwrap(SessionFactory.class).getStatistics();
        statistics.setStatisticsEnabled(true);
        long before = statistics.getPrepareStatementCount();
        request.accept(period);
        return statistics.getPrepareStatementCount() - before;
    }

    private String tokenOf(User user) {
        return jwtTokenProvider.createToken(user.getId(), user.getRole().name());
    }

    /** ClubFixture 의 기본 상태는 승인 대기라, 목록 스코프(ACTIVE·INACTIVE)에 들도록 승격한다. */
    private Club activeClub(String name) {
        Club savedClub = clubRepository.save(ClubFixture.academic(name));
        jdbcTemplate.update("UPDATE club SET status = 'ACTIVE' WHERE id = ?", savedClub.getId());
        return savedClub;
    }

    private Long saveActivePolicy(Long clubId) {
        return feePolicyRepository.save(FeePolicy.create(clubId, "월 회비", 10_000L,
                BillingType.MONTHLY, FeeTargetType.ALL_MEMBERS)).getId();
    }

    private Long saveInactivePolicy(Long clubId) {
        FeePolicy policy = FeePolicy.create(clubId, "지난 학기 회비", 10_000L,
                BillingType.SEMESTER, FeeTargetType.ALL_MEMBERS);
        policy.update(null, null, null, false);
        return feePolicyRepository.save(policy).getId();
    }

    private FeeBill saveBill(Long clubId, Long userId, Long policyId, long amount,
                             LocalDate billingStartDate, LocalDate dueDate, FeeStatus status) {
        return saveBill(clubId, userId, policyId, amount,
                billingStartDate, billingStartDate.plusDays(29), dueDate, status);
    }

    private FeeBill saveBillWithPeriod(Long clubId, Long userId, Long policyId,
                                       String billingStartDate, String billingEndDate, FeeStatus status) {
        return saveBill(clubId, userId, policyId, 10_000L, LocalDate.parse(billingStartDate),
                LocalDate.parse(billingEndDate), LocalDate.parse(billingEndDate), status);
    }

    private FeeBill saveBill(Long clubId, Long userId, Long policyId, long amount, LocalDate billingStartDate,
                             LocalDate billingEndDate, LocalDate dueDate, FeeStatus status) {
        FeeBill bill = FeeBill.issue(clubId, userId, policyId, amount, billingStartDate.toString(),
                billingStartDate, billingEndDate, dueDate);
        if (status == FeeStatus.CANCELLED) {
            bill.cancel();
        } else {
            bill.updateStatus(status);
        }
        return feeBillRepository.save(bill);
    }

    private void saveActivePayment(Long feeBillId, long amount, Long recordedBy) {
        paymentRepository.save(Payment.record(feeBillId, amount, PaymentMethod.TRANSFER,
                Instant.now(), recordedBy, null));
    }

    private void saveVoidedPayment(Long feeBillId, long amount, Long recordedBy) {
        Payment payment = Payment.record(feeBillId, amount, PaymentMethod.TRANSFER,
                Instant.now(), recordedBy, null);
        payment.voidPayment(recordedBy, "중복 입금 정정", Instant.now());
        paymentRepository.save(payment);
    }

    /** created_at 은 JPA 감사 필드라 시드 시점으로 박힌다. 정오로 두어 JVM 존이 달라도 날짜가 바뀌지 않는다. */
    private void markIssuedOn(Long feeBillId, LocalDate issuedDate) {
        jdbcTemplate.update("UPDATE fee_bill SET created_at = ? WHERE id = ?",
                Timestamp.valueOf(issuedDate.atTime(12, 0)), feeBillId);
    }
}
