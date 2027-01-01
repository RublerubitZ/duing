package com.duing.domain.facilitybooking.scheduler;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.ArgumentMatchers.anyList;
import static org.mockito.ArgumentMatchers.anyLong;
import static org.mockito.ArgumentMatchers.anySet;
import static org.mockito.ArgumentMatchers.anyString;
import static org.mockito.ArgumentMatchers.argThat;
import static org.mockito.ArgumentMatchers.eq;
import static org.mockito.Mockito.doAnswer;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.never;
import static org.mockito.Mockito.verify;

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
import com.duing.domain.facility.entity.Facility;
import com.duing.domain.facility.entity.FacilityMonthSnapshot;
import com.duing.domain.facility.entity.FacilityReservation;
import com.duing.domain.facility.entity.FetchStatus;
import com.duing.domain.facility.repository.FacilityMonthSnapshotRepository;
import com.duing.domain.facility.repository.FacilityRepository;
import com.duing.domain.facility.repository.FacilityReservationRepository;
import com.duing.domain.facilitybooking.entity.BookingStatus;
import com.duing.domain.facilitybooking.entity.FacilityBooking;
import com.duing.domain.facilitybooking.repository.FacilityBookingRepository;
import com.duing.domain.facilitybooking.scheduler.FacilityBookingMatchingScheduler.MatchingCycleResult;
import com.duing.domain.facilitybooking.service.FacilityBookingAdminService;
import com.duing.domain.facilitybooking.service.FacilityBookingMatchingService;
import com.duing.domain.facilitybooking.service.FacilityBookingService;
import com.duing.domain.facilitybooking.service.dto.command.CreateFacilityBookingCommand;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import com.duing.global.jobrun.JobRunOutcome;
import com.duing.global.jobrun.MonitoredJob;
import com.duing.global.jobrun.entity.ScheduledJobRun;
import com.duing.global.jobrun.repository.ScheduledJobRunRepository;
import java.lang.reflect.Field;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.List;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.atomic.AtomicBoolean;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

/**
 * 매칭 잡의 예약 단위 실패 격리(try/catch) 계약 고정 테스트 — 스파이 빈으로 특정 예약에만 예외를 주입해야
 * 하므로(컨텍스트 오염 방지) 본체 통합 테스트와 클래스를 분리한다. 픽스처 헬퍼는 같은 패키지의
 * {@link FacilityBookingMatchingSchedulerIntegrationTest} 코드를 그대로 복제한다(사이드 파일 패턴 일치).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = "duing.facility.booking.matching.enabled=true")
class FacilityBookingMatchingFailureIsolationTest extends IntegrationTestBase {

    @Autowired FacilityBookingMatchingScheduler scheduler;
    @MockitoSpyBean FacilityBookingMatchingService matchingService;
    @Autowired FacilityBookingAdminService adminService;
    @Autowired FacilityBookingService bookingService;
    @Autowired FacilityBookingRepository bookingRepository;
    @Autowired FacilityRepository facilityRepository;
    @Autowired FacilityReservationRepository facilityReservationRepository;
    @Autowired FacilityMonthSnapshotRepository snapshotRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired UserRepository userRepository;
    @Autowired ScheduledJobRunRepository scheduledJobRunRepository;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    // ---------- fixtures (FacilityBookingMatchingSchedulerIntegrationTest 와 동일) ----------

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

    private LocalDate bookableDate() {
        // 시각 무관 항상 신청 가능한 날짜(오늘+2) — 고정 슬롯 시각 타임밤을 피한다.
        return BookingWindowFixture.bookableDate();
    }

    private Long approvedBooking(Fixture fixture, User admin, LocalDate date, int startHour, int endHour) {
        Long bookingId = bookingService.create(new CreateFacilityBookingCommand(
                fixture.club().getId(), fixture.leader().getId(), fixture.facility().getId(),
                date, LocalTime.of(startHour, 0), LocalTime.of(endHour, 0), "정기 합주", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE)).bookingId();
        adminService.approve(admin.getId(), bookingId);
        return bookingId;
    }

    private Long approvedBookingWithMatchingRows(Fixture fixture, User admin, LocalDate date,
            int startHour, int endHour, LocalDateTime generation) {
        Long bookingId = approvedBooking(fixture, admin, date, startHour, endHour);
        saveMatchingRows(fixture, date, startHour, endHour, generation);
        return bookingId;
    }

    /** 학교가 예약 동아리 이름으로 그 시간을 1시간 단위 행으로 등록한 상태 — 자동 확정의 증거 행이다. */
    private void saveMatchingRows(Fixture fixture, LocalDate date, int startHour, int endHour,
            LocalDateTime generation) {
        String clubName = clubRepository.findById(fixture.club().getId()).orElseThrow().getName();
        for (int hour = startHour; hour < endHour; hour++) {
            facilityReservationRepository.save(FacilityReservation.create(fixture.facility().getId(),
                    sequence.getAndIncrement(), YearMonth.from(date), date,
                    LocalTime.of(hour, 0), LocalTime.of(hour + 1, 0), clubName, false, generation));
        }
    }

    /** 전 시설 성공 크롤 — 저장된 모든 시설이 이 세대의 성공 집합에 들어간다(세대 결박 판별 근거). */
    private void recordSuccessSnapshot(YearMonth yearMonth, LocalDateTime crawledAt) {
        FacilityMonthSnapshot snapshot = snapshotRepository.findByYearMonth(yearMonth)
                .orElseGet(() -> FacilityMonthSnapshot.create(yearMonth, crawledAt,
                        CrawlSource.SCHEDULER, FetchStatus.FAILED, null));
        snapshot.recordSuccessful(crawledAt, CrawlSource.SCHEDULER, FetchStatus.SUCCESS, null,
                facilityRepository.findAll().stream().map(Facility::getId).toList());
        snapshotRepository.save(snapshot);
    }

    // ---------- tests ----------

    @Test
    @DisplayName("한 건의 매칭 처리 실패가 사이클을 죽이지 않는다 — 나머지 예약은 그대로 자동 확정된다")
    void isolatesPerBookingFailure() throws Exception {
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        LocalDateTime generation = LocalDateTime.now();

        Fixture failingFixture = fixture();
        Long failingBooking = approvedBookingWithMatchingRows(failingFixture, admin, date, 9, 10, generation);
        Fixture healthyFixture = fixture();
        Long healthyBooking = approvedBookingWithMatchingRows(healthyFixture, admin, date, 18, 20, generation);
        recordSuccessSnapshot(YearMonth.from(date), generation);

        // 특정 예약 한 건에만 처리 실패를 주입한다 — 데이터 이상·일시 장애로 한 건이 영구 실패하는 상황 재현
        doThrow(new IllegalStateException("주입된 처리 실패"))
                .when(matchingService).verifyAndConfirm(eq(failingBooking), anyString(), anySet(), anySet());

        MatchingCycleResult cycleResult = scheduler.runMatchingCycle();

        assertThat(cycleResult.confirmedCount()).isEqualTo(1);
        assertThat(cycleResult.failedCount()).as("주입된 한 건 실패만 센다 — 낙관 잠금 경합이 아니다").isEqualTo(1);
        assertThat(bookingRepository.findById(healthyBooking).orElseThrow().getStatus())
                .as("실패 건 이후의 예약도 확정된다 — try/catch 격리가 제거되면 이 단언이 깨진다")
                .isEqualTo(BookingStatus.CONFIRMED);
        assertThat(bookingRepository.findById(failingBooking).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);
    }

    @Test
    @DisplayName("낙관 잠금 경합(관리자 전이 선행)은 설계상 정상 스킵이라 실패로 세지 않는다")
    void optimisticLockContentionIsNotCountedAsFailure() throws Exception {
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        LocalDateTime generation = LocalDateTime.now();
        Fixture contendedFixture = fixture();
        Long contendedBooking = approvedBookingWithMatchingRows(contendedFixture, admin, date, 9, 10, generation);
        recordSuccessSnapshot(YearMonth.from(date), generation);
        doThrow(new ObjectOptimisticLockingFailureException(FacilityBooking.class, contendedBooking))
                .when(matchingService).verifyAndConfirm(eq(contendedBooking), anyString(), anySet(), anySet());

        MatchingCycleResult cycleResult = scheduler.runMatchingCycle();

        verify(matchingService).verifyAndConfirm(eq(contendedBooking), anyString(), anySet(), anySet());
        assertThat(cycleResult.failedCount()).isZero();
        assertThat(cycleResult.confirmedCount()).isZero();
    }

    @Test
    @DisplayName("정기 실행은 확정 수를 결과 수로, 예약 단위 실패와 스냅샷 없이 건너뛴 달을 실패 수로 기록한다")
    void recordsConfirmedAndFailedCountsOnScheduledRun() throws Exception {
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        LocalDateTime generation = LocalDateTime.now();

        Fixture failingFixture = fixture();
        Long failingBooking = approvedBookingWithMatchingRows(failingFixture, admin, date, 9, 10, generation);
        Fixture healthyFixture = fixture();
        approvedBookingWithMatchingRows(healthyFixture, admin, date, 18, 20, generation);
        // 오늘+2 는 이번 달·다음 달 중 한 달에만 든다 — 스냅샷은 그 달에만 두어 다른 달은 건너뛰게 한다.
        recordSuccessSnapshot(YearMonth.from(date), generation);
        doThrow(new IllegalStateException("주입된 처리 실패"))
                .when(matchingService).verifyAndConfirm(eq(failingBooking), anyString(), anySet(), anySet());

        scheduler.runScheduled();

        ScheduledJobRun run = scheduledJobRunRepository.findById(MonitoredJob.FACILITY_BOOKING_MATCHING.name()).orElseThrow();
        assertThat(run.getLastOutcome()).isEqualTo(JobRunOutcome.PARTIAL);
        assertThat(run.getLastResultCount()).isEqualTo(1);
        assertThat(run.getLastFailedCount()).as("주입 실패 1 + 스냅샷 없는 다른 달 1").isEqualTo(2);
    }

    @Test
    @DisplayName("학교 데이터에 확정 근거가 없는 승인 예약은 시설을 잠그는 확정 검증까지 가지 않는다")
    void skipsVerificationForBookingsWithoutEvidence() throws Exception {
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        LocalDateTime generation = LocalDateTime.now();

        Fixture matchedFixture = fixture();
        Long matched = approvedBookingWithMatchingRows(matchedFixture, admin, date, 18, 20, generation);
        Long withoutRows = approvedBooking(fixture(), admin, date, 18, 20);
        Fixture partiallyCoveredFixture = fixture();
        Long partiallyCovered = approvedBooking(partiallyCoveredFixture, admin, date, 18, 20);
        saveMatchingRows(partiallyCoveredFixture, date, 18, 19, generation);
        Fixture otherDayFixture = fixture();
        Long coveredOnOtherDay = approvedBooking(otherDayFixture, admin, date, 18, 20);
        LocalDate otherDay = date.getDayOfMonth() == 1 ? date.plusDays(1) : date.minusDays(1);
        saveMatchingRows(otherDayFixture, otherDay, 18, 20, generation);
        recordSuccessSnapshot(YearMonth.from(date), generation);

        MatchingCycleResult cycleResult = scheduler.runMatchingCycle();

        assertThat(cycleResult.confirmedCount()).isEqualTo(1);
        assertThat(cycleResult.failedCount()).isZero();
        assertThat(bookingRepository.findById(matched).orElseThrow().getStatus()).isEqualTo(BookingStatus.CONFIRMED);
        for (Long unmatched : List.of(withoutRows, partiallyCovered, coveredOnOtherDay)) {
            verify(matchingService, never()).verifyAndConfirm(eq(unmatched), anyString(), anySet(), anySet());
            assertThat(bookingRepository.findById(unmatched).orElseThrow().getStatus())
                    .isEqualTo(BookingStatus.APPROVED);
        }
    }

    @Test
    @DisplayName("거르는 판정이 한 건에서 실패해도 그 건만 실패로 세고 나머지 예약은 확정된다")
    void isolatesPrefilterFailurePerBooking() throws Exception {
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        LocalDateTime generation = LocalDateTime.now();
        Long failingBooking = approvedBookingWithMatchingRows(fixture(), admin, date, 9, 10, generation);
        Long healthyBooking = approvedBookingWithMatchingRows(fixture(), admin, date, 18, 20, generation);
        recordSuccessSnapshot(YearMonth.from(date), generation);
        doThrow(new IllegalStateException("주입된 판정 실패")).when(matchingService)
                .decide(argThat(booking -> booking != null && booking.getId().equals(failingBooking)),
                        anyString(), anyList());

        MatchingCycleResult cycleResult = scheduler.runMatchingCycle();

        assertThat(cycleResult.confirmedCount()).isEqualTo(1);
        assertThat(cycleResult.failedCount()).isEqualTo(1);
        assertThat(bookingRepository.findById(healthyBooking).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.CONFIRMED);
        assertThat(bookingRepository.findById(failingBooking).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);
    }

    @Test
    @DisplayName("거른 뒤 확정 검증 전에 자료가 바뀌면 — 취소·근거 삭제는 확정하지 않고, 늦게 들어온 근거는 다음 실행이 확정한다")
    void rechecksChangesMadeBetweenPrefilterAndVerification() throws Exception {
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        LocalDateTime generation = LocalDateTime.now();

        Long cancelledMeanwhile = approvedBookingWithMatchingRows(fixture(), admin, date, 9, 10, generation);
        Fixture evidenceRemovedFixture = fixture();
        Long evidenceRemoved = approvedBookingWithMatchingRows(evidenceRemovedFixture, admin, date, 9, 10, generation);
        Fixture lateEvidenceFixture = fixture();
        Long lateEvidence = approvedBooking(lateEvidenceFixture, admin, date, 9, 10);
        recordSuccessSnapshot(YearMonth.from(date), generation);

        // 첫 확정 검증 직전에 다른 트랜잭션이 세 가지 변경을 커밋한다 — 어느 예약이 먼저 처리돼도 결과가 같다.
        AtomicBoolean changed = new AtomicBoolean(false);
        doAnswer(invocation -> {
            if (changed.compareAndSet(false, true)) {
                CompletableFuture.runAsync(() -> {
                    adminService.cancel(admin.getId(), cancelledMeanwhile, "학교 측 사정으로 취소");
                    facilityReservationRepository.deleteAll(facilityReservationRepository
                            .findByFacilityIdAndYearMonth(evidenceRemovedFixture.facility().getId(), YearMonth.from(date)));
                    saveMatchingRows(lateEvidenceFixture, date, 9, 10, generation);
                }).join();
            }
            return invocation.callRealMethod();
        }).when(matchingService).verifyAndConfirm(anyLong(), anyString(), anySet(), anySet());

        MatchingCycleResult firstCycle = scheduler.runMatchingCycle();

        assertThat(changed).isTrue();
        assertThat(firstCycle.confirmedCount()).isZero();
        assertThat(firstCycle.failedCount()).isZero();
        assertThat(bookingRepository.findById(cancelledMeanwhile).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.CANCELLED);
        assertThat(bookingRepository.findById(evidenceRemoved).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);
        assertThat(bookingRepository.findById(lateEvidence).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);

        MatchingCycleResult secondCycle = scheduler.runMatchingCycle();

        assertThat(secondCycle.confirmedCount()).isEqualTo(1);
        assertThat(bookingRepository.findById(lateEvidence).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.CONFIRMED);
    }
}
