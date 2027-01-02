package com.duing.domain.facility;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;
import static org.hamcrest.Matchers.contains;
import static org.hamcrest.Matchers.containsString;
import static org.hamcrest.Matchers.equalTo;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.ArgumentMatchers.anyInt;
import static org.mockito.Mockito.times;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.when;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.BookingWindowFixture;
import com.duing.common.fixture.FacilityBookingFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.facility.crawler.SchoolFacilityClient;
import com.duing.domain.facility.entity.CrawlSource;
import com.duing.domain.facility.entity.Facility;
import com.duing.domain.facility.entity.FacilityMonthSnapshot;
import com.duing.domain.facility.entity.FacilityReservation;
import com.duing.domain.facility.entity.FetchStatus;
import com.duing.domain.facility.repository.FacilityMonthSnapshotRepository;
import com.duing.domain.facility.repository.FacilityRepository;
import com.duing.domain.facility.repository.FacilityReservationRepository;
import com.duing.domain.facilitybooking.entity.FacilityBooking;
import com.duing.domain.facilitybooking.exception.FacilityBookingException;
import com.duing.domain.facilitybooking.repository.FacilityBookingRepository;
import com.duing.domain.facilitybooking.service.FacilityBookingAdminQueryService;
import com.duing.domain.facilitybooking.service.FacilityBookingAdminService;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import com.fasterxml.jackson.databind.ObjectMapper;
import io.restassured.RestAssured;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.ZoneId;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicReference;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.context.annotation.Import;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 온디맨드 크롤 영속 회귀 테스트. 조회 서비스에 클래스 레벨 read-only 트랜잭션이 있으면
 * ensureFresh 의 delete+insert 가 그 트랜잭션에 편승해 PostgreSQL 이 25006
 * (read-only 트랜잭션 내 DELETE 금지)으로 거부 → 트랜잭션 abort → 공개 GET 500 이 났다.
 * 미신선 과거월 공개 GET 이 200 + LIVE_FETCH 를 반환하고 예약·월 메타가 실제
 * PostgreSQL 에 영속되는 것까지 검증한다(학교 HTTP 만 stub).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.RANDOM_PORT)
class FacilityOnDemandCrawlIntegrationTest extends IntegrationTestBase {

    private static final ZoneId KST = ZoneId.of("Asia/Seoul");

    @LocalServerPort int port;

    @Autowired FacilityRepository facilityRepository;
    @Autowired FacilityReservationRepository reservationRepository;
    @Autowired FacilityMonthSnapshotRepository snapshotRepository;
    @Autowired FacilityBookingRepository bookingRepository;
    @Autowired FacilityBookingAdminQueryService adminQueryService;
    @Autowired FacilityBookingAdminService adminService;
    @Autowired ClubRepository clubRepository;
    @Autowired UserRepository userRepository;
    @MockitoBean SchoolFacilityClient schoolFacilityClient;

    @Test
    @DisplayName("미캐시 과거월 공개 GET 은 온디맨드 크롤로 200 LIVE_FETCH 를 반환하고 예약과 월 메타를 실제로 영속한다")
    void onDemandCrawlPersistsReservationsAndMeta() throws Exception {
        RestAssured.port = port;
        // 과거월: 스케줄러(현재·다음월) 대상이 아니라 온디맨드 크롤로만 채워지며, ±12개월 창 안이라 400 이 아니다.
        YearMonth pastMonth = YearMonth.now(KST).minusMonths(1);
        Facility savedFacility = facilityRepository.save(Facility.create(4, "공동연습실(1)", "2105", 0));

        ObjectMapper objectMapper = new ObjectMapper();
        // 공개 GET → ensureFresh 는 온디맨드 예산 메서드로 fetch 한다.
        when(schoolFacilityClient.fetchReservationsOnDemand(anyInt(), any())).thenReturn(objectMapper.readTree(
                """
                [{"schedule_seq":"18134","schedule_dept":"고정관념(9:00~20:00)",
                  "schedule_date":"01","schedule_time":"19:00~20:00"}]
                """));

        RestAssured.given()
                .when().get("/api/v1/facilities/usage?yearMonth=" + pastMonth)
                .then()
                .statusCode(HttpStatus.OK.value())
                .body("data.source", equalTo("LIVE_FETCH"));

        List<FacilityReservation> persistedReservations =
                reservationRepository.findByFacilityIdAndYearMonth(savedFacility.getId(), pastMonth);
        assertThat(persistedReservations).hasSize(1);
        assertThat(persistedReservations.get(0).getScheduleSeq()).isEqualTo(18134L);
        assertThat(persistedReservations.get(0).getOrganizationName()).isEqualTo("고정관념");
        // 물결 꼬리 (9:00~20:00) 도 시간 범위는 마커 슬롯(19~20) 대신 전 구간으로 확장 저장된다(V116 유지) —
        // 확보 표기 여부는 securedTail 플래그로만 갈린다(V118 행 단위 분류).
        assertThat(persistedReservations.get(0).getStartTime()).isEqualTo(LocalTime.of(9, 0));
        assertThat(persistedReservations.get(0).getEndTime()).isEqualTo(LocalTime.of(20, 0));

        FacilityMonthSnapshot monthMeta = snapshotRepository.findByYearMonth(pastMonth).orElseThrow();
        assertThat(monthMeta.getFetchStatus()).isEqualTo(FetchStatus.SUCCESS);
    }

    @Test
    @DisplayName("낡은 저장본이 있는 달의 공개 GET 은 학교가 정상이면 첫 사람부터 저장본이 아니라 방금 수집한 예약을 LIVE_FETCH 로 받는다")
    void firstReaderGetsLatestWhenSchoolIsHealthy() throws Exception {
        RestAssured.port = port;
        // 위아래 테스트와 다른 달 — 월별 쿨다운(30초)이 in-memory 다.
        YearMonth staleMonth = YearMonth.now(KST).minusMonths(3);
        LocalDateTime crawledAt = LocalDateTime.now(KST).minusDays(2);
        Facility savedFacility = facilityRepository.save(Facility.create(4, "공동연습실(1)", "2105", 0));
        snapshotRepository.save(FacilityMonthSnapshot.create(
                staleMonth, crawledAt, CrawlSource.SCHEDULER, FetchStatus.SUCCESS, null));
        reservationRepository.save(FacilityReservation.create(savedFacility.getId(), 18000L, staleMonth,
                staleMonth.atDay(1), LocalTime.of(9, 0), LocalTime.of(10, 0), "옛예약", false, crawledAt));
        when(schoolFacilityClient.fetchReservationsOnDemand(anyInt(), any())).thenReturn(new ObjectMapper().readTree(
                """
                [{"schedule_seq":"18134","schedule_dept":"새예약",
                  "schedule_date":"01","schedule_time":"19:00~20:00"}]
                """));

        RestAssured.given()
                .when().get("/api/v1/facilities/usage?yearMonth=" + staleMonth)
                .then()
                .statusCode(HttpStatus.OK.value())
                .header(HttpHeaders.CACHE_CONTROL, containsString("max-age=60"))
                .body("data.source", equalTo("LIVE_FETCH"))
                .body("data.stale", equalTo(false))
                .body("data.facilities[0].reservations.organization", contains("새예약"));
    }

    @Test
    @DisplayName("낡은 저장본이 있는 달의 공개 GET 은 학교가 제때 답하지 않으면 저장본을 STALE_CACHE 로 돌려주고, 뒤에서 수집한 예약은 다음 조회에 CACHE 로 보인다")
    void staleSnapshotIsServedBeforeSchoolAnswers() {
        RestAssured.port = port;
        // 위 테스트와 다른 달 — 월별 쿨다운(30초)이 in-memory 라 같은 달이면 이 수집이 생략된다.
        YearMonth staleMonth = YearMonth.now(KST).minusMonths(2);
        LocalDateTime crawledAt = LocalDateTime.now(KST).minusDays(2);
        Facility savedFacility = facilityRepository.save(Facility.create(4, "공동연습실(1)", "2105", 0));
        snapshotRepository.save(FacilityMonthSnapshot.create(
                staleMonth, crawledAt, CrawlSource.SCHEDULER, FetchStatus.SUCCESS, null));
        reservationRepository.save(FacilityReservation.create(savedFacility.getId(), 18000L, staleMonth,
                staleMonth.atDay(1), LocalTime.of(9, 0), LocalTime.of(10, 0), "옛예약", false, crawledAt));
        CountDownLatch schoolAnswers = new CountDownLatch(1);
        AtomicReference<String> crawlThreadName = new AtomicReference<>();
        when(schoolFacilityClient.fetchReservationsOnDemand(anyInt(), any())).thenAnswer(invocation -> {
            crawlThreadName.set(Thread.currentThread().getName());
            schoolAnswers.await(10, TimeUnit.SECONDS);
            return new ObjectMapper().readTree(
                    """
                    [{"schedule_seq":"18134","schedule_dept":"새예약",
                      "schedule_date":"01","schedule_time":"19:00~20:00"}]
                    """);
        });

        try {
            RestAssured.given()
                    .when().get("/api/v1/facilities/usage?yearMonth=" + staleMonth)
                    .then()
                    .statusCode(HttpStatus.OK.value())
                    // 브라우저가 옛 자료를 들고 있으면 뒤 수집이 끝난 뒤 다시 열어도 새 자료가 안 보인다.
                    .header(HttpHeaders.CACHE_CONTROL, containsString("no-store"))
                    .body("data.source", equalTo("STALE_CACHE"))
                    .body("data.stale", equalTo(true))
                    .body("data.facilities[0].reservations.organization", contains("옛예약"));
        } finally {
            schoolAnswers.countDown();
        }

        await().atMost(Duration.ofSeconds(10)).untilAsserted(() -> RestAssured.given()
                .when().get("/api/v1/facilities/usage?yearMonth=" + staleMonth)
                .then()
                .statusCode(HttpStatus.OK.value())
                .header(HttpHeaders.CACHE_CONTROL, containsString("max-age=60"))
                .body("data.source", equalTo("CACHE"))
                .body("data.stale", equalTo(false))
                .body("data.facilities[0].reservations.organization", contains("새예약")));
        verify(schoolFacilityClient, times(1)).fetchReservationsOnDemand(anyInt(), any());
        // 실행기 빈이 여럿이라 전용 실행기가 꽂혔는지 스레드 이름으로 고정한다.
        assertThat(crawlThreadName.get()).startsWith("facility-refresh-");
    }

    @Test
    @DisplayName("낡은 저장본에서 비어 있던 시간을 학교가 그사이 다른 단체에 내줬으면, 학교 응답이 느려도 총동연 상세가 최신을 기다리고 승인은 409 로 막힌다")
    void approvalIsNeverJudgedOnStaleRowsWhenSchoolAnswersSlowly() {
        LocalDate date = BookingWindowFixture.bookableDate();
        YearMonth month = YearMonth.from(date);
        LocalDateTime crawledAt = LocalDateTime.now(KST).minusHours(1);
        Facility facility = facilityRepository.save(
                BookingWindowFixture.opened(Facility.create(4, "공동연습실(1)", "2105", 0)));
        snapshotRepository.save(FacilityMonthSnapshot.create(
                month, crawledAt, CrawlSource.SCHEDULER, FetchStatus.SUCCESS, null));
        User leader = userRepository.save(User.create("2026000001", "리더", "hashed", UserRole.STUDENT, Grade.FRESHMAN,
                College.IT_ENGINEERING, "미설정", "010-0000-0000", LocalDateTime.now()));
        Club club = clubRepository.save(Club.create("대관동아리", ClubCategory.OTHER, "분과", "설명", null));
        Long bookingId = bookingRepository.save(FacilityBooking.request(facility.getId(), club.getId(), leader.getId(), date,
                LocalTime.of(18, 0), LocalTime.of(20, 0), "정기 합주", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE)).getId();
        // 공개 조회가 기다려 주는 2초보다 느린 학교 — 상세가 공개 조회와 같은 경로를 타면 승인이 통과해 이 테스트가 깨진다.
        when(schoolFacilityClient.fetchReservationsOnDemand(anyInt(), any())).thenAnswer(invocation -> {
            Thread.sleep(3_000);
            return new ObjectMapper().readTree(
                    """
                    [{"schedule_seq":"18135","schedule_dept":"문화팀",
                      "schedule_date":"%02d","schedule_time":"19:00~20:00"}]
                    """.formatted(date.getDayOfMonth()));
        });

        adminQueryService.getDetail(bookingId);

        assertThatThrownBy(() -> adminService.approve(leader.getId(), bookingId))
                .isInstanceOf(FacilityBookingException.SchoolConflictException.class);
    }
}
