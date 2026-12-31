package com.duing.domain.facilitybooking.service;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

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
import com.duing.domain.facilitybooking.exception.FacilityBookingException;
import com.duing.domain.facilitybooking.repository.FacilityBookingRepository;
import com.duing.domain.facilitybooking.repository.FacilityBookingStatusHistoryRepository;
import com.duing.domain.facilitybooking.service.dto.command.CreateFacilityBookingCommand;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import java.lang.reflect.Field;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.orm.ObjectOptimisticLockingFailureException;

/**
 * 관리자 액션 서비스(승인 재검증·거절·수동확정·충돌·취소) 통합 테스트.
 * 픽스처 헬퍼(saveUser/saveActiveClub/saveFacility/fixture/bookableDate/sequence)는
 * 같은 패키지의 {@link FacilityBookingServiceIntegrationTest} 코드를 그대로 복제한다(사이드 파일 패턴 일치).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
class FacilityBookingAdminServiceIntegrationTest extends IntegrationTestBase {

    @Autowired FacilityBookingAdminService adminService;
    @Autowired FacilityBookingService bookingService;
    @Autowired FacilityBookingRepository bookingRepository;
    @Autowired FacilityBookingStatusHistoryRepository historyRepository;
    @Autowired FacilityRepository facilityRepository;
    @Autowired FacilityReservationRepository facilityReservationRepository;
    @Autowired FacilityMonthSnapshotRepository snapshotRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired UserRepository userRepository;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    // ---------- fixtures (FacilityBookingServiceIntegrationTest 와 동일) ----------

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

    // ---------- tests ----------

    private Long pendingBooking(Fixture fixture, LocalDate date, int startHour, int endHour) {
        return bookingService.create(new CreateFacilityBookingCommand(
                fixture.club().getId(), fixture.leader().getId(), fixture.facility().getId(),
                date, LocalTime.of(startHour, 0), LocalTime.of(endHour, 0), "정기 합주", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE)).bookingId();
    }

    @Test
    @DisplayName("신청 후 시설 오픈일을 미래로 옮기거나 닫아도 접수된 예약의 승인·취소는 그대로 된다 — 관리자 경로는 창을 보지 않는다")
    void adminActionsIgnoreLaterOpenDateChanges() throws Exception {
        User admin = saveUser("총동연");

        Fixture movedForward = fixture();
        Long approvedAfterMove = pendingBooking(movedForward, bookableDate(), 18, 20);
        Facility movedFacility = facilityRepository.findById(movedForward.facility().getId()).orElseThrow();
        movedFacility.changeBookingOpenDate(LocalDate.now(ZoneId.of("Asia/Seoul")).plusDays(10));
        facilityRepository.save(movedFacility);

        adminService.approve(admin.getId(), approvedAfterMove);
        assertThat(bookingRepository.findById(approvedAfterMove).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);

        adminService.cancel(admin.getId(), approvedAfterMove, "학교 측 사정으로 예약 취소");
        assertThat(bookingRepository.findById(approvedAfterMove).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.CANCELLED);

        Fixture closed = fixture();
        Long approvedAfterClose = pendingBooking(closed, bookableDate(), 18, 20);
        Facility closedFacility = facilityRepository.findById(closed.facility().getId()).orElseThrow();
        closedFacility.changeBookingOpenDate(null); // 총동연이 시설을 다시 닫음
        facilityRepository.save(closedFacility);

        adminService.approve(admin.getId(), approvedAfterClose);
        assertThat(bookingRepository.findById(approvedAfterClose).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);
    }

    @Test
    @DisplayName("승인은 APPROVED + 결정자·크롤 기준 시각 + 이력을 남긴다")
    void approveHappyPath() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        Long bookingId = pendingBooking(fixture, bookableDate(), 18, 20);

        adminService.approve(admin.getId(), bookingId);

        FacilityBooking approved = bookingRepository.findById(bookingId).orElseThrow();
        assertThat(approved.getStatus()).isEqualTo(BookingStatus.APPROVED);
        assertThat(approved.getDecidedById()).isEqualTo(admin.getId());
        var histories = historyRepository.findByBookingIdOrderByCreatedAtDesc(bookingId);
        assertThat(histories.get(0).getNewStatus()).isEqualTo(BookingStatus.APPROVED);
        assertThat(histories.get(0).getChangedById()).isEqualTo(admin.getId());
    }

    @Test
    @DisplayName("부분 파싱으로 세대 성공 집합에서 빠진 시설의 승인은 크롤 기준 시각을 월 메타 세대가 아니라 실제 보유 행의 최종 반영 시각으로 남긴다")
    void approveFallsBackToRowCrawledAtWhenFacilityIsNotSyncedInGeneration() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        YearMonth month = YearMonth.from(date);
        // 이 시설의 행은 구세대(1시간 전)에 마지막으로 반영됐고, 월 메타는 그 뒤 부분 파싱 세대(PARTIAL)로 갱신됐다.
        LocalDateTime rowCrawledAt = LocalDateTime.now().withNano(0).minusHours(1);
        LocalDateTime partialGeneration = rowCrawledAt.plusHours(1);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), month, date,
                LocalTime.of(9, 0), LocalTime.of(10, 0), "문화팀", false, rowCrawledAt));
        FacilityMonthSnapshot snapshot = snapshotRepository.findByYearMonth(month)
                .orElseGet(() -> FacilityMonthSnapshot.create(month, partialGeneration,
                        CrawlSource.SCHEDULER, FetchStatus.FAILED, null));
        snapshot.recordSuccessful(partialGeneration, CrawlSource.SCHEDULER, FetchStatus.PARTIAL,
                "예약 부분 파싱 실패: skipped=1", List.of()); // 부분 파싱 시설은 세대 성공 집합에 들지 않는다
        snapshotRepository.save(snapshot);
        Long bookingId = pendingBooking(fixture, date, 18, 20);

        adminService.approve(admin.getId(), bookingId);

        FacilityBooking approved = bookingRepository.findById(bookingId).orElseThrow();
        assertThat(approved.getStatus()).isEqualTo(BookingStatus.APPROVED);
        assertThat(approved.getCrawlBasisAt()).isEqualTo(rowCrawledAt); // 스냅샷 세대(partialGeneration)가 아니다
        assertThat(historyRepository.findByBookingIdOrderByCreatedAtDesc(bookingId).get(0).getCrawlBasisAt())
                .isEqualTo(rowCrawledAt);
    }

    @Test
    @DisplayName("승인 중 스냅샷 조회 뒤에 새 세대 행이 커밋됐으면(행이 스냅샷보다 새로움) 크롤 기준 시각은 스냅샷 세대가 아니라 실제 검증한 행의 반영 시각이다")
    void approveUsesRowCrawledAtWhenRowsAreNewerThanSnapshot() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        YearMonth month = YearMonth.from(date);
        LocalDateTime snapshotGeneration = LocalDateTime.now().withNano(0).minusMinutes(10);
        LocalDateTime newerRowCrawledAt = snapshotGeneration.plusMinutes(10);
        FacilityMonthSnapshot snapshot = snapshotRepository.findByYearMonth(month)
                .orElseGet(() -> FacilityMonthSnapshot.create(month, snapshotGeneration,
                        CrawlSource.SCHEDULER, FetchStatus.FAILED, null));
        snapshot.recordSuccessful(snapshotGeneration, CrawlSource.SCHEDULER, FetchStatus.SUCCESS, null,
                List.of(fixture.facility().getId())); // 이 시설은 스냅샷 세대에 synced
        snapshotRepository.save(snapshot);
        // 스냅샷 세대보다 새로운 행 — 신세대 크롤이 행을 먼저 커밋한 상태(겹치지 않는 시간대라 승인은 통과한다).
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), month, date,
                LocalTime.of(9, 0), LocalTime.of(10, 0), "문화팀", false, newerRowCrawledAt));
        Long bookingId = pendingBooking(fixture, date, 18, 20);

        adminService.approve(admin.getId(), bookingId);

        FacilityBooking approved = bookingRepository.findById(bookingId).orElseThrow();
        assertThat(approved.getCrawlBasisAt()).isEqualTo(newerRowCrawledAt); // 스냅샷 세대(snapshotGeneration)가 아니다
        assertThat(historyRepository.findByBookingIdOrderByCreatedAtDesc(bookingId).get(0).getCrawlBasisAt())
                .isEqualTo(newerRowCrawledAt);
    }

    @Test
    @DisplayName("행이 스냅샷 세대보다 오래된 정상 상태에서는 크롤 기준 시각이 스냅샷 세대다 — 행 crawledAt 은 마지막 변경 시각이라 세대 표식이 아니다")
    void approveUsesSnapshotGenerationWhenRowsAreNotNewer() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        YearMonth month = YearMonth.from(date);
        LocalDateTime snapshotGeneration = LocalDateTime.now().withNano(0).minusMinutes(10);
        LocalDateTime olderRowCrawledAt = snapshotGeneration.minusMinutes(10);
        FacilityMonthSnapshot snapshot = snapshotRepository.findByYearMonth(month)
                .orElseGet(() -> FacilityMonthSnapshot.create(month, snapshotGeneration,
                        CrawlSource.SCHEDULER, FetchStatus.FAILED, null));
        snapshot.recordSuccessful(snapshotGeneration, CrawlSource.SCHEDULER, FetchStatus.SUCCESS, null,
                List.of(fixture.facility().getId()));
        snapshotRepository.save(snapshot);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), month, date,
                LocalTime.of(9, 0), LocalTime.of(10, 0), "문화팀", false, olderRowCrawledAt));
        Long bookingId = pendingBooking(fixture, date, 18, 20);

        adminService.approve(admin.getId(), bookingId);

        assertThat(bookingRepository.findById(bookingId).orElseThrow().getCrawlBasisAt()).isEqualTo(snapshotGeneration);
    }

    @Test
    @DisplayName("승인 시 크롤 실예약 행과 겹치면 SchoolConflict 409, 어떤 행과도 겹치지 않는 신청만 승인된다")
    void approveRevalidatesAgainstSchoolRows() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        Long blocked = pendingBooking(fixture, date, 18, 20);
        // 신청 이후에 학교 실예약 행(꼬리 없음)이 크롤로 유입된 상황
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(19, 0), LocalTime.of(20, 0), "문화팀", false, LocalDateTime.now()));

        assertThatThrownBy(() -> adminService.approve(admin.getId(), blocked))
                .isInstanceOf(FacilityBookingException.SchoolConflictException.class);

        // 물결 꼬리에서 확장된 행 — 확보 대상 미지정 이름이라 CRAWLED 폴백, 겹치는 승인은 409 다.
        Long expandedBlocked = pendingBooking(fixture, date, 9, 11);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(9, 0), LocalTime.of(12, 0), "고정관념", true, LocalDateTime.now()));
        assertThatThrownBy(() -> adminService.approve(admin.getId(), expandedBlocked))
                .isInstanceOf(FacilityBookingException.SchoolConflictException.class);

        // 어떤 크롤 행과도 겹치지 않는 신청은 승인된다.
        Long allowed = pendingBooking(fixture, date, 13, 15);
        adminService.approve(admin.getId(), allowed);
        assertThat(bookingRepository.findById(allowed).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);
    }

    @Test
    @DisplayName("학교 선반영 — 자기 동아리 이름의 실예약 행과만 겹치는 신청은 승인되고, 타 단체 행이 함께 겹치면 409 payload 에 타 단체 행만 실린다")
    void approveTreatsOwnClubRowsAsReflectionNotConflict() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        String ownName = fixture.club().getName();

        // 운영 실태(2026-09): 학교에 먼저 제출·반영된 뒤 두잉 신청을 처리하면 자기 행이 409 를 내 거절로만 닫혔다.
        Long reflected = pendingBooking(fixture, date, 18, 20);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(20, 0), ownName, false, LocalDateTime.now()));
        adminService.approve(admin.getId(), reflected);
        assertThat(bookingRepository.findById(reflected).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);

        Long mixed = pendingBooking(fixture, date, 13, 15);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(13, 0), LocalTime.of(14, 0), ownName, false, LocalDateTime.now()));
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(14, 0), LocalTime.of(15, 0), "문화팀", false, LocalDateTime.now()));
        assertThatThrownBy(() -> adminService.approve(admin.getId(), mixed))
                .isInstanceOfSatisfying(FacilityBookingException.SchoolConflictException.class,
                        conflict -> assertThat(conflict.getConflicts())
                                .extracting(FacilityBookingException.SchoolConflictException.ConflictItem::organization)
                                .containsExactly("문화팀"));
    }

    @ParameterizedTest
    @EnumSource(value = ClubStatus.class, names = {"ACTIVE", "INACTIVE"})
    @DisplayName("정규화 키 충돌 — 같은 키를 쓰는 동아리가 둘이면(운영 중단 포함) 자기 이름 행도 타 단체 행일 수 있어 승인은 409 로 유지된다")
    void approveKeepsSchoolConflictWhenClubKeyCollides(ClubStatus collidingStatus) throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        String ownName = fixture.club().getName();
        // 공백만 다른 이름 — 정규화 후 같은 키로 붕괴한다(자동 확정도 같은 이유로 포기하는 케이스).
        Club collidingClub = Club.create(ownName.replace("-", " -"), ClubCategory.OTHER, "분과", "설명", null);
        Field statusField = Club.class.getDeclaredField("status");
        statusField.setAccessible(true);
        statusField.set(collidingClub, collidingStatus);
        clubRepository.save(collidingClub);

        Long blocked = pendingBooking(fixture, date, 18, 20);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(20, 0), ownName, false, LocalDateTime.now()));

        assertThatThrownBy(() -> adminService.approve(admin.getId(), blocked))
                .isInstanceOf(FacilityBookingException.SchoolConflictException.class);
    }

    @ParameterizedTest
    @EnumSource(value = ClubStatus.class, names = {"PENDING_APPROVAL", "REJECTED"})
    @DisplayName("승인 전 동아리(승인 대기·반려)가 같은 정규화 키를 써도 운영 중인 동아리의 확보 행·자기 반영 행 판정은 그대로다 — 학생 등록 신청만으로 예약이 막히지 않는다")
    void approveIgnoresNameCollisionWithUnapprovedClub(ClubStatus unapprovedStatus) throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        String ownName = fixture.club().getName();
        Club securedClub = saveActiveClub("확보동아리");
        securedClub.changeFacilitySecuredTimeTarget(true);
        clubRepository.save(securedClub);
        Field statusField = Club.class.getDeclaredField("status");
        statusField.setAccessible(true);
        for (String collidingName : List.of(ownName + "(공대)", securedClub.getName() + "(공대)")) {
            Club unapprovedClub = Club.create(collidingName, ClubCategory.OTHER, null, "설명", null);
            statusField.set(unapprovedClub, unapprovedStatus);
            clubRepository.save(unapprovedClub);
        }
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(9, 0), LocalTime.of(22, 0), securedClub.getName(), true, LocalDateTime.now()));

        Long overSecuredRow = pendingBooking(fixture, date, 13, 15);
        Long overOwnReflection = pendingBooking(fixture, date, 18, 20);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(20, 0), ownName, false, LocalDateTime.now()));

        for (Long bookingId : List.of(overSecuredRow, overOwnReflection)) {
            adminService.approve(admin.getId(), bookingId);
            assertThat(bookingRepository.findById(bookingId).orElseThrow().getStatus())
                    .isEqualTo(BookingStatus.APPROVED);
        }
    }

    @Test
    @DisplayName("확보 행과만 겹치는 승인은 409 없이 성공하고, 실예약 행이 함께 겹치면 conflicts 에 실예약 행만 실린다")
    void approveIgnoresSecuredRowsAndExcludesThemFromConflictPayload() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        Club securedClub = saveActiveClub("확보동아리");
        securedClub.changeFacilitySecuredTimeTarget(true);
        clubRepository.save(securedClub);
        // 확보 동아리 상시 확보 물결 행 9~22 — 승인 재검증의 차단 대상이 아니다(확보 시간 비차단 전환).
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(9, 0), LocalTime.of(22, 0), securedClub.getName(), true, LocalDateTime.now()));

        Long allowed = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), allowed);
        assertThat(bookingRepository.findById(allowed).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);

        // 실예약 행이 함께 겹치면 409 — 승인 불가 사유 목록(conflicts)에 확보 행은 실리지 않는다.
        Long blocked = pendingBooking(fixture, date, 13, 15);
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(13, 0), LocalTime.of(14, 0), "문화팀", false, LocalDateTime.now()));
        assertThatThrownBy(() -> adminService.approve(admin.getId(), blocked))
                .isInstanceOfSatisfying(FacilityBookingException.SchoolConflictException.class,
                        conflict -> assertThat(conflict.getConflicts())
                                .extracting(FacilityBookingException.SchoolConflictException.ConflictItem::organization)
                                .containsExactly("문화팀"));
    }

    @Test
    @DisplayName("확보 대상 동아리의 무꼬리 실예약 행과 겹치는 승인은 409 다 — 비차단은 물결 확보 행에만 적용된다")
    void approveConflictsWithSecuredClubRealReservationRow() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        Club securedClub = saveActiveClub("확보동아리");
        securedClub.changeFacilitySecuredTimeTarget(true);
        clubRepository.save(securedClub);

        Long blocked = pendingBooking(fixture, date, 18, 20);
        // 확보 동아리 이름이지만 꼬리 없는 실예약 행 — 행 단위 분류로 CRAWLED(차단 복귀), 승인 재검증에 걸린다.
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(19, 0), LocalTime.of(20, 0), securedClub.getName(), false, LocalDateTime.now()));

        assertThatThrownBy(() -> adminService.approve(admin.getId(), blocked))
                .isInstanceOfSatisfying(FacilityBookingException.SchoolConflictException.class,
                        conflict -> assertThat(conflict.getConflicts())
                                .extracting(FacilityBookingException.SchoolConflictException.ConflictItem::organization)
                                .containsExactly(securedClub.getName()));
    }

    @Test
    @DisplayName("수동 확정은 학교 점유행과 겹쳐도 성공한다 — 표기 차이로 자동 매칭이 못 잡은 자기 등록 행의 관리자 오버라이드 경로다")
    void confirmManuallyOverridesSchoolRows() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        Long approved = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), approved);
        // 승인 후 자기 동아리의 학교 등록 행이 표기 차이로 유입 — 정규화 불일치라 자동 매칭 불발(§5.3).
        // 이 시나리오에서 학교 점유 재검증을 걸면 수동 확정이 필요한 모든 경우가 409 가 된다(2026-07-17 감사).
        facilityReservationRepository.save(FacilityReservation.create(
                fixture.facility().getId(), sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(20, 0), "두잉 대관동아리(중앙)", false, LocalDateTime.now()));

        adminService.confirmManually(admin.getId(), approved);

        FacilityBooking confirmed = bookingRepository.findById(approved).orElseThrow();
        assertThat(confirmed.getStatus()).isEqualTo(BookingStatus.CONFIRMED);
        assertThat(confirmed.getConfirmedAt()).isNotNull();
        var histories = historyRepository.findByBookingIdOrderByCreatedAtDesc(approved);
        assertThat(histories.get(0).getNewStatus()).isEqualTo(BookingStatus.CONFIRMED);
        assertThat(histories.get(0).getCrawlBasisAt()).isNotNull(); // 판정 근거 크롤 세대는 계속 기록
    }

    @Test
    @DisplayName("확정 취소는 슬롯을 해제한다 — 취소 후 같은 시간대의 다른 신청이 승인된다")
    void cancellingConfirmedReleasesSlot() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        Long confirmed = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), confirmed);
        adminService.confirmManually(admin.getId(), confirmed);

        adminService.cancel(admin.getId(), confirmed, "학교 측 사정으로 예약 취소");
        assertThat(bookingRepository.findById(confirmed).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.CANCELLED);
        assertThat(historyRepository.findByBookingIdOrderByCreatedAtDesc(confirmed).get(0).getReason())
                .isEqualTo("학교 측 사정으로 예약 취소");

        // CANCELLED 는 EXCLUDE 대상에서 이탈 — 겹치는 타 동아리 신청이 승인까지 통과한다
        User otherLeader = saveUser("리더B");
        Club otherClub = saveActiveClub("후속동아리");
        clubMemberRepository.save(ClubMember.asLeader(otherClub, otherLeader));
        Long successor = bookingService.create(new CreateFacilityBookingCommand(
                otherClub.getId(), otherLeader.getId(), fixture.facility().getId(),
                date, LocalTime.of(18, 0), LocalTime.of(20, 0), "정기 합주", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE)).bookingId();
        adminService.approve(admin.getId(), successor);
        assertThat(bookingRepository.findById(successor).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);
    }

    @Test
    @DisplayName("아카이브된 시설의 신청은 승인되지 않는다 — 시설 잠금 하 아카이브 재검증")
    void approveRejectsArchivedFacility() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        Long bookingId = pendingBooking(fixture, bookableDate(), 18, 20);
        // 신청 접수 후 일일 시설 동기화가 학교 목록에서 사라진 시설을 아카이브한 상황
        Facility archived = facilityRepository.findById(fixture.facility().getId()).orElseThrow();
        archived.archive(LocalDateTime.now());
        facilityRepository.save(archived);

        assertThatThrownBy(() -> adminService.approve(admin.getId(), bookingId))
                .isInstanceOf(FacilityBookingException.ArchivedFacilityConflictException.class);
        assertThat(bookingRepository.findById(bookingId).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.PENDING);
    }

    @Test
    @DisplayName("아카이브된 시설의 승인 건은 수동 확정되지 않는다 — 잔존 크롤 행 오확정 방지")
    void confirmManuallyRejectsArchivedFacility() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        Long bookingId = pendingBooking(fixture, bookableDate(), 18, 20);
        adminService.approve(admin.getId(), bookingId);
        Facility archived = facilityRepository.findById(fixture.facility().getId()).orElseThrow();
        archived.archive(LocalDateTime.now());
        facilityRepository.save(archived);

        assertThatThrownBy(() -> adminService.confirmManually(admin.getId(), bookingId))
                .isInstanceOf(FacilityBookingException.ArchivedFacilityConflictException.class);
        assertThat(bookingRepository.findById(bookingId).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);
    }

    @Test
    @DisplayName("겹치는 두 PENDING 을 동시에 승인하면 정확히 1건만 APPROVED 다 (시설 잠금 직렬화)")
    void concurrentApproveSerializesPerFacility() throws Exception {
        Fixture first = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();
        Long firstBooking = pendingBooking(first, date, 18, 20);
        // 타 동아리의 겹치는 PENDING (PENDING 겹침은 설계상 허용)
        User otherLeader = saveUser("리더B");
        Club otherClub = saveActiveClub("경쟁동아리");
        clubMemberRepository.save(ClubMember.asLeader(otherClub, otherLeader));
        Long secondBooking = bookingService.create(new CreateFacilityBookingCommand(
                otherClub.getId(), otherLeader.getId(), first.facility().getId(),
                date, LocalTime.of(19, 0), LocalTime.of(21, 0), "회의", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE)).bookingId();

        // 두 스레드를 같은 출발선에서 풀어 실제 경합을 만든다 — invokeAll 은 블로킹이라
        // startGate 를 열 틈이 없으므로 submit 으로 Future 를 먼저 확보한 뒤 gate 를 연다.
        CountDownLatch startGate = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        Callable<Throwable> approveFirst = () -> {
            startGate.await(5, TimeUnit.SECONDS);
            return tryApprove(admin.getId(), firstBooking);
        };
        Callable<Throwable> approveSecond = () -> {
            startGate.await(5, TimeUnit.SECONDS);
            return tryApprove(admin.getId(), secondBooking);
        };
        List<Future<Throwable>> outcomes = List.of(pool.submit(approveFirst), pool.submit(approveSecond));
        startGate.countDown();
        pool.shutdown();
        assertThat(pool.awaitTermination(15, TimeUnit.SECONDS)).isTrue();

        long successes = outcomes.stream().map(this::quietGet).filter(failure -> failure == null).count();
        assertThat(successes).as("정확히 한 건만 승인").isEqualTo(1);
        List<Throwable> failures = outcomes.stream().map(this::quietGet)
                .filter(failure -> failure != null).toList();
        assertThat(failures).hasSize(1);
        assertThat(failures.get(0))
                .as("후행은 잠금 대기 후 선행의 APPROVED 를 보고 우아한 409 로 실패해야 한다 — 제약 위반이면 잠금 회귀")
                .isInstanceOf(FacilityBookingException.SlotUnavailableException.class);
        long approvedCount = bookingRepository.findOverlapping(first.facility().getId(), date,
                List.of(BookingStatus.APPROVED), LocalTime.of(18, 0), LocalTime.of(21, 0)).size();
        assertThat(approvedCount).isEqualTo(1);
    }

    @Test
    @DisplayName("거절·수동확정·충돌전환·관리자취소 전이와 이력이 규칙대로 동작한다")
    void adminTransitionsFollowMatrix() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        LocalDate date = bookableDate();

        Long rejected = pendingBooking(fixture, date, 9, 10);
        adminService.reject(admin.getId(), rejected, "시설 점검 기간입니다");
        assertThat(bookingRepository.findById(rejected).orElseThrow().getRejectReason())
                .isEqualTo("시설 점검 기간입니다");

        Long confirmed = pendingBooking(fixture, date, 11, 12);
        adminService.approve(admin.getId(), confirmed);
        adminService.confirmManually(admin.getId(), confirmed);
        assertThat(bookingRepository.findById(confirmed).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.CONFIRMED);
        // CONFIRMED 취소는 관리자 전용 복구 경로 — 학교 측 취소·오확정 정정(§4.3)
        adminService.cancel(admin.getId(), confirmed, "학교 측 취소 확인");
        assertThat(bookingRepository.findById(confirmed).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.CANCELLED);

        Long conflicted = pendingBooking(fixture, date, 13, 14);
        adminService.approve(admin.getId(), conflicted);
        adminService.markConflict(admin.getId(), conflicted, "문화팀 일정과 충돌");
        // CONFLICT 재승인 경로(§4.2)
        adminService.approve(admin.getId(), conflicted);
        assertThat(bookingRepository.findById(conflicted).orElseThrow().getStatus())
                .isEqualTo(BookingStatus.APPROVED);

        adminService.cancel(admin.getId(), conflicted, "동아리 요청으로 취소");
        FacilityBooking cancelled = bookingRepository.findById(conflicted).orElseThrow();
        assertThat(cancelled.getStatus()).isEqualTo(BookingStatus.CANCELLED);
        assertThat(cancelled.getRejectReason()).isNull(); // 취소 사유는 이력에만
        assertThat(historyRepository.findByBookingIdOrderByCreatedAtDesc(conflicted).get(0).getReason())
                .isEqualTo("동아리 요청으로 취소");
    }

    @Test
    @DisplayName("같은 신청에 승인과 거절이 동시에 들어오면 정확히 한 쪽만 성공한다 — @Version 백스톱")
    void concurrentApproveAndRejectOnSameBookingSerializes() throws Exception {
        Fixture fixture = fixture();
        User admin = saveUser("총동연");
        Long bookingId = pendingBooking(fixture, bookableDate(), 18, 20);

        CountDownLatch startGate = new CountDownLatch(1);
        ExecutorService pool = Executors.newFixedThreadPool(2);
        Callable<Throwable> approveTask = () -> {
            startGate.await(5, TimeUnit.SECONDS);
            return tryApprove(admin.getId(), bookingId);
        };
        Callable<Throwable> rejectTask = () -> {
            startGate.await(5, TimeUnit.SECONDS);
            try {
                adminService.reject(admin.getId(), bookingId, "동시 거절");
                return null;
            } catch (Throwable failure) {
                return failure;
            }
        };
        List<Future<Throwable>> outcomes = List.of(pool.submit(approveTask), pool.submit(rejectTask));
        startGate.countDown();
        pool.shutdown();
        assertThat(pool.awaitTermination(15, TimeUnit.SECONDS)).isTrue();

        long successes = outcomes.stream().map(this::quietGet).filter(failure -> failure == null).count();
        assertThat(successes).as("정확히 한 전이만 커밋").isEqualTo(1);
        Throwable loserFailure = outcomes.stream().map(this::quietGet)
                .filter(failure -> failure != null).findFirst().orElseThrow();
        // 패자는 늦은 flush 의 낙관 잠금 충돌(동시 커밋) 또는 선행 커밋을 본 상태 가드(순차화) 로 실패한다 —
        // 둘 다 409 로 변환되는 정상 거부 경로이며, 벌크 UPDATE 등으로 @Version 이 우회되면 이 단언이 깨진다.
        assertThat(loserFailure).isInstanceOfAny(ObjectOptimisticLockingFailureException.class,
                FacilityBookingException.InvalidStatusTransitionException.class);

        FacilityBooking finalState = bookingRepository.findById(bookingId).orElseThrow();
        assertThat(finalState.getStatus()).isIn(BookingStatus.APPROVED, BookingStatus.REJECTED);
        var histories = historyRepository.findByBookingIdOrderByCreatedAtDesc(bookingId);
        assertThat(histories).as("생성 이력 + 승자 전이 이력만 남는다").hasSize(2);
        assertThat(histories.get(0).getNewStatus()).isEqualTo(finalState.getStatus());
    }

    private Throwable tryApprove(Long adminId, Long bookingId) {
        try {
            adminService.approve(adminId, bookingId);
            return null;
        } catch (Throwable failure) {
            return failure;
        }
    }

    private Throwable quietGet(Future<Throwable> future) {
        try {
            return future.get(10, TimeUnit.SECONDS);
        } catch (Exception executionFailure) {
            return executionFailure;
        }
    }
}
