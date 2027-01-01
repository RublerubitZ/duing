package com.duing.domain.facilitybooking.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.tuple;
import static org.mockito.ArgumentMatchers.any;
import static org.mockito.BDDMockito.given;
import static org.mockito.BDDMockito.then;
import static org.mockito.Mockito.never;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.BookingWindowFixture;
import com.duing.common.fixture.FacilityBookingFixture;
import com.duing.domain.club.entity.Club;
import com.duing.domain.club.entity.ClubCategory;
import com.duing.domain.club.entity.ClubStatus;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.entity.ClubMember;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.facility.entity.CrawlSource;
import com.duing.domain.facility.entity.DataSource;
import com.duing.domain.facility.entity.Facility;
import com.duing.domain.facility.entity.FacilityMonthSnapshot;
import com.duing.domain.facility.entity.FacilityReservation;
import com.duing.domain.facility.entity.FetchStatus;
import com.duing.domain.facility.repository.FacilityMonthSnapshotRepository;
import com.duing.domain.facility.repository.FacilityRepository;
import com.duing.domain.facility.repository.FacilityReservationRepository;
import com.duing.domain.facility.service.FacilityCrawlService;
import com.duing.domain.facilitybooking.entity.BookingStatus;
import com.duing.domain.facilitybooking.entity.FacilityBooking;
import com.duing.domain.facilitybooking.repository.FacilityBookingRepository;
import com.duing.domain.facilitybooking.repository.FacilityBookingStatusHistoryRepository;
import com.duing.domain.facilitybooking.service.FacilityBookingAdminQueryService.AdminBookingDetailResult;
import com.duing.domain.facilitybooking.service.FacilityBookingAdminQueryService.AdminBookingSummaryCounts;
import com.duing.domain.facilitybooking.service.FacilityBookingAdminQueryService.AdminBookingSummaryResult;
import com.duing.domain.facilitybooking.service.FacilityBookingAdminQueryService.OverlapContext;
import com.duing.domain.facilitybooking.service.dto.command.CreateFacilityBookingCommand;
import com.duing.domain.facilitybooking.service.dto.query.AdminBookingQueueSort;
import com.duing.domain.facilitybooking.service.dto.query.AdminBookingSearchCondition;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import java.lang.reflect.Field;
import java.time.Clock;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.time.temporal.ChronoUnit;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.ValueSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageRequest;
import org.springframework.test.context.bean.override.mockito.MockitoBean;

/**
 * 관리자 큐·상세·대시보드 조회 서비스 통합 테스트.
 * 픽스처 헬퍼(saveUser/saveActiveClub/saveFacility/fixture/bookableDate/pendingBooking/sequence)는
 * 같은 패키지의 {@link FacilityBookingAdminServiceIntegrationTest} 코드를 그대로 복제한다(사이드 파일 패턴 일치).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class FacilityBookingAdminQueryIntegrationTest extends IntegrationTestBase {

    @Autowired FacilityBookingAdminQueryService queryService;
    @Autowired FacilityBookingAdminService adminService;
    @Autowired FacilityBookingService bookingService;
    @Autowired FacilityBookingRepository bookingRepository;
    @Autowired FacilityBookingStatusHistoryRepository historyRepository;
    @Autowired FacilityRepository facilityRepository;
    @Autowired FacilityReservationRepository facilityReservationRepository;
    @Autowired FacilityMonthSnapshotRepository facilityMonthSnapshotRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired UserRepository userRepository;
    @Autowired Clock clock;

    // 온디맨드 크롤 차단 — 실제 학교 서버 HTTP 시도를 막는다(전례: FacilityAvailabilityAcceptanceTest).
    // 스냅샷이 없고 STALE_CACHE 를 반환하므로 getDetail 의 stale 은 true 로 내려간다.
    @MockitoBean FacilityCrawlService facilityCrawlService;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    @BeforeEach
    void stubCrawl() {
        given(facilityCrawlService.ensureFresh(any())).willReturn(DataSource.STALE_CACHE);
    }

    // ---------- fixtures (FacilityBookingAdminServiceIntegrationTest 와 동일) ----------

    private User saveUser(String name) {
        long unique = sequence.getAndIncrement();
        return userRepository.save(User.create(
                String.format("%010d", unique % 10_000_000_000L), name + unique, "hashed",
                UserRole.STUDENT, Grade.FRESHMAN, College.IT_ENGINEERING, "미설정",
                "010-0000-0000", LocalDateTime.now()));
    }

    private Club saveActiveClub(String name) throws Exception {
        Club club = Club.create(name + "-" + sequence.getAndIncrement(),
                ClubCategory.OTHER, "분과", "설명", null);
        Field statusField = Club.class.getDeclaredField("status");
        statusField.setAccessible(true);
        statusField.set(club, ClubStatus.ACTIVE);
        club.changeCentralClub(true); // 시설 예약 신청은 중앙동아리만 가능(설계 spec 2026-07-18)
        return clubRepository.save(club);
    }

    private Facility saveFacility() {
        // 오픈일 NULL = 닫힘이라 신청 경로가 400 이 된다 — 예약을 만드는 시드는 열린 시설이어야 한다.
        return facilityRepository.save(BookingWindowFixture.opened(Facility.create(
                (int) (sequence.getAndIncrement() % 100_000), "커뮤니티룸(1)", "1503호", 0)));
    }

    private record Fixture(User leader, Club club, Facility facility) {}

    private Fixture fixture() throws Exception {
        User leader = saveUser("리더");
        Club club = saveActiveClub("대관동아리");
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        return new Fixture(leader, club, saveFacility());
    }

    /** 같은 시설을 나눠 쓰는 동아리 픽스처 — 동아리별 정렬을 한 시설 안에서 비교하기 위해 시설을 공유한다. */
    private Fixture fixtureOn(String clubName, Facility facility) throws Exception {
        User leader = saveUser("리더");
        Club club = saveActiveClub(clubName);
        clubMemberRepository.save(ClubMember.asLeader(club, leader));
        return new Fixture(leader, club, facility);
    }

    private LocalDate bookableDate() {
        // 시각 무관 항상 신청 가능한 날짜(오늘+2) — 고정 슬롯 시각 타임밤을 피한다.
        return BookingWindowFixture.bookableDate();
    }

    private Long pendingBooking(Fixture fixture, LocalDate date, int startHour, int endHour) {
        return bookingService.create(new CreateFacilityBookingCommand(
                fixture.club().getId(), fixture.leader().getId(), fixture.facility().getId(),
                date, LocalTime.of(startHour, 0), LocalTime.of(endHour, 0), "정기 합주", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE)).bookingId();
    }

    /**
     * 특정 상태의 신청을 신청 검증(기간·EXCLUDE 우회) 없이 직접 만든다 — summary 카운트 분포 구성용.
     * PENDING 만든 뒤 도메인 전이 메서드로 목표 상태에 도달한다. APPROVED/CONFIRMED 는 EXCLUDE 제약이
     * 있으므로 호출부가 겹치지 않는 슬롯을 준다.
     */
    private Long saveInStatus(Fixture fixture, Long adminId, LocalDate date, int startHour, int endHour,
                              BookingStatus target, LocalDateTime decidedAt) {
        FacilityBooking booking = FacilityBooking.request(
                fixture.facility().getId(), fixture.club().getId(), fixture.leader().getId(),
                date, LocalTime.of(startHour, 0), LocalTime.of(endHour, 0), "정기 합주", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE);
        switch (target) {
            case PENDING -> { }
            case APPROVED -> booking.approve(adminId, null, decidedAt);
            case CONFIRMED -> {
                booking.approve(adminId, null, decidedAt);
                booking.confirmManually(decidedAt);
            }
            case CONFLICT -> {
                booking.approve(adminId, null, decidedAt);
                booking.markConflict("충돌");
            }
            case REJECTED -> booking.reject(adminId, "거절", decidedAt);
            default -> throw new IllegalArgumentException("지원하지 않는 상태: " + target);
        }
        return bookingRepository.save(booking).getId();
    }

    // ---------- tests ----------

    @Test
    @DisplayName("큐는 상태·시설 필터와 페이지를 적용하고 APPROVED 에 경과일·충돌 의심 플래그를 파생한다")
    void queueFiltersAndDerivesFlags() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        String clubName = clubRepository.findById(fixture.club().getId()).orElseThrow().getName();

        // APPROVED 필터에서 제외되어야 하는 PENDING 2건
        pendingBooking(fixture, date, 9, 10);
        pendingBooking(fixture, date, 10, 11);

        // APPROVED 1건 — 승인 후 이름 불일치 점유행이 겹쳐 conflictSuspected true 가 되도록 승인 다음에 주입한다
        Long approved = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), approved);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(19, 0), LocalTime.of(20, 0), "전혀다른단체", false, LocalDateTime.now()));

        Page<AdminBookingSummaryResult> queue = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.APPROVED, null, null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10));

        assertThat(queue.getTotalElements()).isEqualTo(1); // PENDING 2건은 상태 필터로 제외
        AdminBookingSummaryResult row = queue.getContent().get(0);
        assertThat(row.bookingId()).isEqualTo(approved);
        assertThat(row.status()).isEqualTo(BookingStatus.APPROVED);
        assertThat(row.clubName()).isEqualTo(clubName);
        assertThat(row.roomName()).isEqualTo("커뮤니티룸(1)");
        assertThat(row.approvedWaitingDays()).isZero(); // 방금 승인 → 경과일 0
        assertThat(row.conflictSuspected()).isTrue();
        assertThat(row.contactPhone()).isEqualTo(FacilityBookingFixture.VALID_CONTACT_PHONE); // 관리자 큐 노출

        // 시설 필터: 일치 시설은 1건, 미일치 시설은 0건
        assertThat(queryService.getQueue(new AdminBookingSearchCondition(
                        BookingStatus.APPROVED, fixture.facility().getId(), null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10)).getTotalElements()).isEqualTo(1);
        assertThat(queryService.getQueue(new AdminBookingSearchCondition(
                        BookingStatus.APPROVED, fixture.facility().getId() + 987_654L, null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10)).getTotalElements()).isZero();

        // 기간 필터 경계(goe/loe — 포함): 예약일 == dateFrom == dateTo 는 포함, 하루라도 벗어나면 제외
        assertThat(queryService.getQueue(new AdminBookingSearchCondition(
                        BookingStatus.APPROVED, null, date, date, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10)).getTotalElements()).isEqualTo(1);
        assertThat(queryService.getQueue(new AdminBookingSearchCondition(
                        BookingStatus.APPROVED, null, date.plusDays(1), null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10)).getTotalElements()).isZero();
        assertThat(queryService.getQueue(new AdminBookingSearchCondition(
                        BookingStatus.APPROVED, null, null, date.minusDays(1), AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10)).getTotalElements()).isZero();
    }

    @Test
    @DisplayName("동아리가 삭제(soft-delete)된 APPROVED 예약은 겹치는 점유행이 있어도 충돌 의심으로 세지 않는다 — 자기 행을 식별할 수 없는 상태는 부분 반영과 같이 조용히 넘긴다")
    void deletedClubBookingIsNotConflictSuspected() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        Long approved = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), approved);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(19, 0), LocalTime.of(20, 0), "전혀다른단체", false, LocalDateTime.now()));
        AdminBookingSearchCondition approvedOnly = new AdminBookingSearchCondition(
                BookingStatus.APPROVED, null, null, null, AdminBookingQueueSort.DEFAULT);
        // 대조: 동아리가 살아 있을 때는 이름 불일치 점유행 겹침 → 충돌 의심이다.
        assertThat(queryService.getQueue(approvedOnly, PageRequest.of(0, 10)).getContent().get(0).conflictSuspected())
                .isTrue();
        assertThat(queryService.getSummary().conflictSuspectedCount()).isEqualTo(1);

        clubRepository.delete(clubRepository.findById(fixture.club().getId()).orElseThrow()); // @SQLDelete soft-delete — IT 는 비트랜잭션이라 즉시 커밋

        AdminBookingSummaryResult row = queryService.getQueue(approvedOnly, PageRequest.of(0, 10)).getContent().get(0);
        assertThat(row.bookingId()).isEqualTo(approved); // 예약 자체는 큐에 남는다
        assertThat(row.clubName()).isEmpty(); // 삭제된 동아리는 @SQLRestriction 으로 이름 조회에서 빠진다
        assertThat(row.conflictSuspected()).isFalse();
        assertThat(row.partiallyMatched()).isFalse();
        assertThat(queryService.getSummary().conflictSuspectedCount()).isZero();
    }

    @Test
    @DisplayName("정규화 일치 이름의 점유행이 겹치면 충돌 의심이 아니다 — 학교가 우리 예약을 등록한 정상 경로")
    void matchingNameOverlapIsNotConflictSuspected() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        String clubName = clubRepository.findById(fixture.club().getId()).orElseThrow().getName();

        Long approved = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), approved);
        // 학교가 동아리명(공백 변형)으로 겹치는 점유행 등록 — 정규화 일치라 충돌 의심 아님
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(19, 0), " " + clubName + " ", false, LocalDateTime.now()));

        Page<AdminBookingSummaryResult> queue = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.APPROVED, null, null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10));

        assertThat(queue.getContent().get(0).conflictSuspected()).isFalse();
    }

    @Test
    @DisplayName("확보 행 위 APPROVED 는 충돌 의심이 아니고, 요약 KPI 와 상세 SCHOOL 겹침에서도 확보 행이 제외된다")
    void securedRowOverlapIsNotConflictSuspected() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        Club securedClub = saveActiveClub("확보동아리");
        securedClub.changeFacilitySecuredTimeTarget(true);
        clubRepository.save(securedClub);
        // 확보 동아리 상시 확보 물결 행 9~22 위에 타 동아리 신청 → 승인 — 비차단 전환으로 성립하는 정규 경로.
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(9, 0), LocalTime.of(22, 0), securedClub.getName(), true, LocalDateTime.now()));
        Long approved = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), approved);

        Page<AdminBookingSummaryResult> queue = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.APPROVED, null, null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10));

        // 이름 불일치 점유행 겹침이지만 확보 행은 충돌 증거에서 제외된다 — 오배지 해소(리뷰 P2 #01).
        assertThat(queue.getContent().get(0).conflictSuspected()).isFalse();
        assertThat(queryService.getSummary().conflictSuspectedCount()).isZero();
        // 상세의 SCHOOL 겹침 목록에서도 빠진다 — 비차단 행을 SCHOOL 로 내리면 "학교 측이 막는다" 오표기다.
        assertThat(queryService.getDetail(approved).overlaps())
                .noneMatch(context -> context.source().equals("SCHOOL"));
    }

    @Test
    @DisplayName("PENDING 큐는 오래된 순(createdAt asc)으로 정렬한다 — §9.7 기본 뷰")
    void pendingQueueOrdersOldestFirst() throws Exception {
        Fixture fixture = fixture();
        LocalDate date = bookableDate();
        Long first = pendingBooking(fixture, date, 9, 10);   // 먼저 생성
        Long second = pendingBooking(fixture, date, 10, 11);  // 나중 생성

        Page<AdminBookingSummaryResult> queue = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.PENDING, null, null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10));

        assertThat(queue.getContent()).extracting(AdminBookingSummaryResult::bookingId)
                .containsExactly(first, second); // 오래된 순
    }

    @Test
    @DisplayName("USAGE_ASC 는 이용일 → 시작 시각 오름차순으로 정렬한다 — 신청 순서와 무관")
    void usageAscOrdersByReservationDateThenStartTime() throws Exception {
        Fixture fixture = fixture();
        LocalDate earlierDate = bookableDate();
        LocalDate laterDate = earlierDate.plusDays(1);
        Long laterDateBooking = pendingBooking(fixture, laterDate, 9, 10);       // 가장 먼저 신청
        Long earlierDateLateSlot = pendingBooking(fixture, earlierDate, 11, 12);
        Long earlierDateEarlySlot = pendingBooking(fixture, earlierDate, 9, 10); // 가장 나중 신청

        Page<AdminBookingSummaryResult> queue = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.PENDING, null, null, null,
                        AdminBookingQueueSort.USAGE_ASC),
                PageRequest.of(0, 10));

        assertThat(queue.getContent()).extracting(AdminBookingSummaryResult::bookingId)
                .containsExactly(earlierDateEarlySlot, earlierDateLateSlot, laterDateBooking);
    }

    @Test
    @DisplayName("USAGE_ASC 동일 이용일시는 기존 보조 정렬(PENDING=오래된 순, 그 외=최신순)을 그대로 따른다")
    void usageAscTieKeepsExistingSecondaryOrder() throws Exception {
        LocalDate date = bookableDate();
        Long first = pendingBooking(fixture(), date, 9, 10);  // 서로 다른 동아리·시설이 같은 슬롯을 신청
        Long second = pendingBooking(fixture(), date, 9, 10);

        assertThat(queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.PENDING, null, null, null,
                        AdminBookingQueueSort.USAGE_ASC),
                PageRequest.of(0, 10)).getContent())
                .extracting(AdminBookingSummaryResult::bookingId).containsExactly(first, second);
        assertThat(queryService.getQueue(
                new AdminBookingSearchCondition(null, null, null, null, AdminBookingQueueSort.USAGE_ASC),
                PageRequest.of(0, 10)).getContent())
                .extracting(AdminBookingSummaryResult::bookingId).containsExactly(second, first);
    }

    @Test
    @DisplayName("CREATED_DESC 는 PENDING 탭에서도 기본 오래된 순을 뒤집어 최근 신청을 앞에 둔다")
    void createdDescPutsLatestFirstEvenInPendingQueue() throws Exception {
        Fixture fixture = fixture();
        LocalDate date = bookableDate();
        Long first = pendingBooking(fixture, date, 9, 10);   // 먼저 생성
        Long second = pendingBooking(fixture, date, 10, 11);  // 나중 생성

        Page<AdminBookingSummaryResult> queue = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.PENDING, null, null, null,
                        AdminBookingQueueSort.CREATED_DESC),
                PageRequest.of(0, 10));

        assertThat(queue.getContent()).extracting(AdminBookingSummaryResult::bookingId)
                .containsExactly(second, first);
    }

    @Test
    @DisplayName("CLUB 은 동아리 이름 가나다순 뒤 같은 동아리 안에서 이용일시 오름차순이다 — 동아리 생성·신청 순서와 무관")
    void clubSortOrdersByClubNameThenUsage() throws Exception {
        // 이름 순서(가 < 나)와 id 순서(나 먼저 저장)를 엇갈리게 해 이름 정렬임을 증명한다.
        Facility facility = saveFacility();
        Fixture na = fixtureOn("나동아리", facility);
        Fixture ga = fixtureOn("가동아리", facility);
        LocalDate date = bookableDate();
        Long naEarly = pendingBooking(na, date, 9, 10);
        Long gaLate = pendingBooking(ga, date.plusDays(1), 9, 10); // 가동아리 중 나중 이용일을 먼저 신청
        Long gaEarly = pendingBooking(ga, date, 11, 12);

        Page<AdminBookingSummaryResult> queue = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.PENDING, facility.getId(), null, null,
                        AdminBookingQueueSort.CLUB),
                PageRequest.of(0, 10));

        assertThat(queue.getContent()).extracting(AdminBookingSummaryResult::bookingId)
                .containsExactly(gaEarly, gaLate, naEarly);
        assertThat(queue.getTotalElements()).isEqualTo(3); // 정렬용 조인이 count 를 부풀리지 않는다
    }

    @Test
    @DisplayName("USAGE_DESC 는 이용일 → 시작 시각 내림차순이고 동일 이용일시는 기본 보조 정렬을 따른다")
    void usageDescOrdersLatestUsageFirst() throws Exception {
        Fixture fixture = fixture();
        LocalDate earlierDate = bookableDate();
        LocalDate laterDate = earlierDate.plusDays(1);
        Long earlierDateEarlySlot = pendingBooking(fixture, earlierDate, 9, 10);
        Long earlierDateLateSlot = pendingBooking(fixture, earlierDate, 11, 12);
        Long laterDateBooking = pendingBooking(fixture, laterDate, 9, 10);
        Long sameSlotOtherClub = pendingBooking(fixture(), laterDate, 9, 10); // 동일 이용일시, 나중 신청

        Page<AdminBookingSummaryResult> queue = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.PENDING, null, null, null,
                        AdminBookingQueueSort.USAGE_DESC),
                PageRequest.of(0, 10));

        assertThat(queue.getContent()).extracting(AdminBookingSummaryResult::bookingId)
                .containsExactly(laterDateBooking, sameSlotOtherClub, earlierDateLateSlot, earlierDateEarlySlot);
    }

    @Test
    @DisplayName("정규화 일치 이름 점유행이 부분만 덮으면 partiallyMatched true·conflictSuspected false 다")
    void partiallyMatchedWhenSameNameRowPartiallyCovers() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        String clubName = clubRepository.findById(fixture.club().getId()).orElseThrow().getName();

        Long approved = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), approved);
        // 동아리명(공백 변형)으로 18~19 만 덮는 점유행 — 19~20 미커버라 자동 확정 불발, 부분 반영 표시 대상
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(19, 0), " " + clubName + " ", false, LocalDateTime.now()));

        AdminBookingSummaryResult row = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.APPROVED, null, null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10)).getContent().get(0);

        assertThat(row.partiallyMatched()).isTrue();
        assertThat(row.conflictSuspected()).isFalse();
    }

    @Test
    @DisplayName("정규화 일치 이름 점유행이 전 슬롯을 단일 행으로 완전 커버하면 partiallyMatched false 다 — 자동 확정 판정 대상")
    void notPartiallyMatchedWhenFullyCoveredBySingleRow() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        String clubName = clubRepository.findById(fixture.club().getId()).orElseThrow().getName();

        Long approved = pendingBooking(fixture, date, 18, 19); // 단일 1시간 슬롯
        adminService.approve(admin.getId(), approved);
        // 동아리명(공백 변형)으로 18~19 전 슬롯을 단일 행으로 완전 커버 — 자동 확정 판정 대상이라 부분 반영이 아니다
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(19, 0), " " + clubName + " ", false, LocalDateTime.now()));

        AdminBookingSummaryResult row = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.APPROVED, null, null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10)).getContent().get(0);

        assertThat(row.partiallyMatched()).isFalse();
        assertThat(row.conflictSuspected()).isFalse();
    }

    @Test
    @DisplayName("확보 미지정 동아리의 물결 확보 행은 이름이 일치해도 부분 반영이 아니다 — 자동 확정의 증거 기준(물결 행 제외)과 같다")
    void unflaggedClubSecuredTailRowIsNotPartiallyMatched() throws Exception {
        Fixture fixture = fixture(); // 기본 확보 시간 대상 OFF(기본값) — 물결 행은 CRAWLED 분류(차단)로 남는다
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        String clubName = clubRepository.findById(fixture.club().getId()).orElseThrow().getName();

        Long approved = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), approved);
        // 동아리명 물결 확보 표기 행이 18~19 를 덮는다 — 자동 확정(decide)은 이 행을 증거에서 행 단위로 제외하므로
        // 큐가 부분 반영으로 세면 오지 않는 자동 확정을 기다리게 하는 오배지다(P2-01).
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(19, 0), clubName, true, LocalDateTime.now()));

        AdminBookingSummaryResult row = queryService.getQueue(
                new AdminBookingSearchCondition(BookingStatus.APPROVED, null, null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10)).getContent().get(0);

        assertThat(row.partiallyMatched()).isFalse();
        assertThat(row.conflictSuspected()).isFalse(); // 같은 이름 행이라 타 단체 겹침도 아니다
    }

    @Test
    @DisplayName("상세는 겹침 컨텍스트(SCHOOL·INTERNAL·PENDING 수)와 이력·stale 을 담는다")
    void detailCarriesOverlapContextHistoryAndStale() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();

        // 타 동아리 신청을 먼저 PENDING 으로 만든다 — create 는 APPROVED/CONFIRMED 겹침을 차단하므로,
        // 겹치는 PENDING↔APPROVED 상태를 만들려면 승인은 대상·제3 PENDING 을 만든 뒤에 해야 한다.
        User otherLeader = saveUser("리더B");
        Club otherClub = saveActiveClub("경쟁동아리");
        clubMemberRepository.save(ClubMember.asLeader(otherClub, otherLeader));
        Long otherApproved = bookingService.create(new CreateFacilityBookingCommand(
                otherClub.getId(), otherLeader.getId(), fixture.facility().getId(),
                date, LocalTime.of(18, 0), LocalTime.of(20, 0), "회의", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE)).bookingId();
        String otherClubName = clubRepository.findById(otherClub.getId()).orElseThrow().getName();

        // 대상 PENDING (18-19) — otherApproved(18-20)·제3 PENDING(18-19)과 겹친다
        Long target = pendingBooking(fixture, date, 18, 19);

        // 겹치는 다른 PENDING (제3동아리) — overlappingPendingCount 1(자기 제외)
        User thirdLeader = saveUser("리더C");
        Club thirdClub = saveActiveClub("제3동아리");
        clubMemberRepository.save(ClubMember.asLeader(thirdClub, thirdLeader));
        bookingService.create(new CreateFacilityBookingCommand(
                thirdClub.getId(), thirdLeader.getId(), fixture.facility().getId(),
                date, LocalTime.of(18, 0), LocalTime.of(19, 0), "연습", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE));

        // 이제 타 동아리 승인 → 대상 PENDING 이 APPROVED 와 겹치는 상태(INTERNAL 컨텍스트 대상)
        adminService.approve(admin.getId(), otherApproved);

        // 점유행(SCHOOL) 겹침 — 신청/승인 검증을 우회해 직접 주입
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(19, 0), "문화팀", false, LocalDateTime.now()));

        AdminBookingDetailResult detail = queryService.getDetail(target);

        assertThat(detail.status()).isEqualTo(BookingStatus.PENDING);
        assertThat(detail.stale()).isTrue(); // ensureFresh 목이 STALE_CACHE
        // 승인 판단 화면이라 공개 조회와 달리 수집을 기다리는 쪽을 쓴다
        then(facilityCrawlService).should().ensureFresh(YearMonth.from(date));
        assertThat(detail.overlappingPendingCount()).isEqualTo(1); // 제3동아리 PENDING(자기 제외)
        assertThat(detail.overlaps()).hasSize(2); // SCHOOL 1 + INTERNAL 1
        assertThat(detail.overlaps()).anySatisfy(context -> {
            assertThat(context.source()).isEqualTo("SCHOOL");
            assertThat(context.organization()).isEqualTo("문화팀");
        });
        assertThat(detail.overlaps()).anySatisfy(context -> {
            assertThat(context.source()).isEqualTo("INTERNAL");
            assertThat(context.organization()).isEqualTo(otherClubName);
        });
        assertThat(detail.history()).isNotEmpty(); // 생성 이력(null→PENDING)
        assertThat(detail.contactPhone()).isEqualTo(FacilityBookingFixture.VALID_CONTACT_PHONE); // 관리자 상세 노출
    }

    @Test
    @DisplayName("관리자 상세는 대표 연락처를 노출하고, V85 이전 기존 행(빈 값)은 null 로 폴백한다")
    void detailExposesContactPhoneAndFallsBackToNullForLegacyRow() throws Exception {
        Fixture fixture = fixture();
        LocalDate date = bookableDate();

        // 신규 신청(요청 검증 통과 값) → 관리자 상세에 그대로 노출
        Long fresh = pendingBooking(fixture, date, 9, 10);
        assertThat(queryService.getDetail(fresh).contactPhone())
                .isEqualTo(FacilityBookingFixture.VALID_CONTACT_PHONE);

        // V85 로 채워진 기존 행(빈 문자열)을 리포지토리로 직접 재현 → 상세에서 null 폴백
        FacilityBooking legacy = bookingRepository.save(FacilityBooking.request(
                fixture.facility().getId(), fixture.club().getId(), fixture.leader().getId(),
                date, LocalTime.of(11, 0), LocalTime.of(12, 0), "정기 합주", null, ""));

        assertThat(queryService.getDetail(legacy.getId()).contactPhone()).isNull();
    }

    @Test
    @DisplayName("summary 는 상태별 카운트를 정확히 센다")
    void summaryCountsByStatus() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate today = LocalDate.now(clock);
        LocalDateTime decidedFiveDaysAgo = LocalDateTime.now(clock).minusDays(5);
        LocalDateTime decidedTwoDaysAgo = LocalDateTime.now(clock).minusDays(2);

        // PENDING 2건(모두 오늘 생성) — pendingCount 2, todaySubmittedCount 2
        saveInStatus(fixture, admin.getId(), today, 14, 15, BookingStatus.PENDING, null);
        saveInStatus(fixture, admin.getId(), today, 15, 16, BookingStatus.PENDING, null);

        // APPROVED 2건 — 가장 오래된 결정 5일 전 → oldestApprovedWaitingDays 5
        saveInStatus(fixture, admin.getId(), today, 9, 10, BookingStatus.APPROVED, decidedFiveDaysAgo);
        saveInStatus(fixture, admin.getId(), today, 10, 11, BookingStatus.APPROVED, decidedTwoDaysAgo);

        // CONFLICT 1건
        saveInStatus(fixture, admin.getId(), today, 16, 17, BookingStatus.CONFLICT, decidedTwoDaysAgo);

        // CONFIRMED — 이달(오늘) 1건 + 다른 달 1건(월 필터로 제외돼야 함)
        saveInStatus(fixture, admin.getId(), today, 11, 12, BookingStatus.CONFIRMED, decidedTwoDaysAgo);
        saveInStatus(fixture, admin.getId(), today.minusMonths(2), 9, 10, BookingStatus.CONFIRMED, decidedTwoDaysAgo);

        // REJECTED 1건 — PENDING/APPROVED 카운트에 섞이지 않아야 함
        saveInStatus(fixture, admin.getId(), today, 17, 18, BookingStatus.REJECTED, decidedTwoDaysAgo);

        // 9~10 APPROVED 와 겹치는 이름 불일치 점유행 — 충돌 의심 1건을 만든다(10~11 APPROVED 는 미겹침)
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(today), today,
                LocalTime.of(9, 0), LocalTime.of(10, 0), "전혀다른단체", false, LocalDateTime.now()));

        AdminBookingSummaryCounts summary = queryService.getSummary();

        assertThat(summary.pendingCount()).isEqualTo(2);
        // 오늘 접수는 상태 무관 — 이 테스트가 만든 8건(2 PENDING+2 APPROVED+1 CONFLICT+2 CONFIRMED+1 REJECTED)이
        // 모두 오늘(KST) 생성됐다. reservationDate 가 두 달 전인 CONFIRMED 도 "오늘 접수"엔 포함된다.
        assertThat(summary.todaySubmittedCount()).isEqualTo(8);
        assertThat(summary.oldestPendingWaitingDays()).isZero(); // PENDING 은 오늘 생성 → 경과일 0
        assertThat(summary.approvedWaitingCount()).isEqualTo(2);
        assertThat(summary.oldestApprovedWaitingDays()).isEqualTo(5);
        assertThat(summary.conflictCount()).isEqualTo(1);
        assertThat(summary.conflictSuspectedCount()).isEqualTo(1); // 이름 불일치 점유행 겹친 APPROVED 1건
        assertThat(summary.confirmedThisMonthCount()).isEqualTo(1);
        assertThat(summary.crawledAt()).isNull(); // 스냅샷 없는 상태 — 수집 시각 없음(개편 스펙 A1 폴백)
    }

    @Test
    @DisplayName("대시보드 요약에 당월 크롤 스냅샷의 마지막 수집 시각이 포함된다")
    void summaryExposesCurrentMonthCrawledAt() {
        // 값 단언은 PG timestamp 정밀도(MICROS)로 절단해 저장 왕복과 일치시킨다.
        LocalDateTime crawledAt = LocalDateTime.now(clock).minusMinutes(5).truncatedTo(ChronoUnit.MICROS);
        facilityMonthSnapshotRepository.save(FacilityMonthSnapshot.create(
                YearMonth.now(clock), crawledAt, CrawlSource.ON_DEMAND, FetchStatus.SUCCESS, null));

        AdminBookingSummaryCounts summary = queryService.getSummary();

        assertThat(summary.crawledAt()).isEqualTo(crawledAt);
    }

    @Test
    @DisplayName("큐 행에 신청 인원이 포함된다")
    void queueRowExposesAttendeeCount() throws Exception {
        Fixture fixture = fixture();
        LocalDate date = bookableDate();
        bookingRepository.save(FacilityBooking.request(
                fixture.facility().getId(), fixture.club().getId(), fixture.leader().getId(), date,
                LocalTime.of(9, 0), LocalTime.of(10, 0), "정기 합주", 20,
                FacilityBookingFixture.VALID_CONTACT_PHONE));

        Page<AdminBookingSummaryResult> queue = queryService.getQueue(
                new AdminBookingSearchCondition(null, fixture.facility().getId(), null, null, AdminBookingQueueSort.DEFAULT),
                PageRequest.of(0, 10));

        assertThat(queue.getContent())
                .extracting(AdminBookingSummaryResult::attendeeCount)
                .containsExactly(20);
    }

    @Test
    @DisplayName("관리자 상세 — 자기 동아리 이름의 실예약 행은 SCHOOL 겹침이 아니라 OWN(학교 반영)으로 내리고, 타 단체 행만 SCHOOL 이다")
    void detailTagsOwnClubRowsAsReflection() throws Exception {
        Fixture fixture = fixture();
        LocalDate date = bookableDate();
        String ownName = fixture.club().getName();
        Long target = pendingBooking(fixture, date, 18, 20);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(20, 0), ownName, false, LocalDateTime.now()));
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(19, 0), LocalTime.of(20, 0), "문화팀", false, LocalDateTime.now()));

        AdminBookingDetailResult detail = queryService.getDetail(target);

        assertThat(detail.overlaps())
                .extracting(OverlapContext::source, OverlapContext::organization)
                .containsExactlyInAnyOrder(tuple("OWN", ownName), tuple("SCHOOL", "문화팀"));
    }

    @Test
    @DisplayName("지난달 이전 예약의 상세는 공개 조회처럼 잠깐만 기다리고, 최신을 받지 못했으면 저장본의 수집 시각과 경고를 함께 보여 준다")
    void pastMonthDetailWaitsBrieflyAndWarnsWhenLatestIsMissing() throws Exception {
        LocalDate pastDate = YearMonth.now(clock).minusMonths(1).atDay(10);
        YearMonth pastMonth = YearMonth.from(pastDate);
        LocalDateTime crawledAt = LocalDateTime.now(clock).minusDays(2).truncatedTo(ChronoUnit.MICROS);
        facilityMonthSnapshotRepository.save(FacilityMonthSnapshot.create(
                pastMonth, crawledAt, CrawlSource.SCHEDULER, FetchStatus.SUCCESS, null));
        given(facilityCrawlService.serveStaleWhileRefreshing(pastMonth)).willReturn(DataSource.STALE_CACHE);
        Long pastBooking = saveInStatus(fixture(), saveUser("총동연").getId(), pastDate, 18, 19,
                BookingStatus.APPROVED, crawledAt);

        AdminBookingDetailResult detail = queryService.getDetail(pastBooking);

        assertThat(detail.stale()).isTrue();
        assertThat(detail.crawlBasisAt()).isEqualTo(crawledAt);
        then(facilityCrawlService).should(never()).ensureFresh(any());
    }

    @ParameterizedTest
    @ValueSource(ints = {0, 1})
    @DisplayName("승인을 판단하는 당월·익월 상세는 저장본을 먼저 주는 경로를 타지 않고 학교 수집을 끝까지 기다린다")
    void approvalDetailNeverTakesStoredFirstPath(int monthsAhead) throws Exception {
        LocalDate date = YearMonth.now(clock).plusMonths(monthsAhead).atDay(10);
        Long booking = saveInStatus(fixture(), null, date, 18, 19, BookingStatus.PENDING, null);

        queryService.getDetail(booking);

        then(facilityCrawlService).should().ensureFresh(YearMonth.from(date));
        then(facilityCrawlService).should(never()).serveStaleWhileRefreshing(any());
    }
}
