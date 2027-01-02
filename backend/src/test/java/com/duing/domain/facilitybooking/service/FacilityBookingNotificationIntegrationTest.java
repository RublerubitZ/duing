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
import com.duing.domain.facilitybooking.entity.FacilityBooking;
import com.duing.domain.facilitybooking.repository.FacilityBookingRepository;
import com.duing.domain.notification.entity.Notification;
import com.duing.domain.notification.entity.NotificationType;
import com.duing.domain.notification.event.FacilityBookingConfirmedEvent;
import com.duing.domain.notification.listener.FacilityBookingNotificationListener;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.facilitybooking.service.dto.command.CreateFacilityBookingCommand;
import com.duing.domain.user.entity.College;
import com.duing.domain.user.entity.Grade;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.entity.UserRole;
import com.duing.domain.user.repository.UserRepository;
import java.lang.reflect.Field;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.time.YearMonth;
import java.util.ArrayList;
import java.util.List;
import java.util.Set;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CyclicBarrier;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.atomic.AtomicLong;
import java.util.stream.Stream;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.system.CapturedOutput;
import org.springframework.boot.test.system.OutputCaptureExtension;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.orm.ObjectOptimisticLockingFailureException;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 예약 상태 전이 → 인앱 알림 발행(스펙 §7.6 이행, 2026-07-17 감사 후속) 통합 테스트.
 * 리스너가 전이 트랜잭션의 커밋 직전에 수신자별 알림을 dedup 멱등으로 남기는지 검증한다.
 * 픽스처 헬퍼는 같은 패키지의 {@link FacilityBookingServiceIntegrationTest} 코드를 그대로 복제한다(사이드 파일 패턴).
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest
@ExtendWith(OutputCaptureExtension.class)
class FacilityBookingNotificationIntegrationTest extends IntegrationTestBase {

    @Autowired FacilityBookingService bookingService;
    @Autowired FacilityBookingAdminService adminService;
    @Autowired FacilityBookingMatchingService matchingService;
    @Autowired NotificationRepository notificationRepository;
    @Autowired FacilityRepository facilityRepository;
    @Autowired FacilityReservationRepository facilityReservationRepository;
    @Autowired FacilityMonthSnapshotRepository snapshotRepository;
    @Autowired ClubRepository clubRepository;
    @Autowired ClubMemberRepository clubMemberRepository;
    @Autowired UserRepository userRepository;
    @Autowired FacilityBookingRepository facilityBookingRepository;
    @Autowired FacilityBookingNotificationListener notificationListener;
    @Autowired ApplicationEventPublisher eventPublisher;
    @Autowired TransactionTemplate transactionTemplate;
    @Autowired JdbcTemplate jdbcTemplate;

    private final AtomicLong sequence = new AtomicLong(System.nanoTime());

    // ---------- fixtures (FacilityBookingServiceIntegrationTest 와 동일) ----------

    private User saveUser(String name) {
        long unique = sequence.getAndIncrement();
        return userRepository.save(User.create(
                String.format("%010d", unique % 10_000_000_000L), name + unique, "hashed",
                UserRole.STUDENT, Grade.FRESHMAN, College.IT_ENGINEERING, "미설정",
                "010-0000-0000", LocalDateTime.now()));
    }

    private User saveAdmin(String name) {
        long unique = sequence.getAndIncrement();
        return userRepository.save(User.create(
                String.format("%010d", unique % 10_000_000_000L), name + unique, "hashed",
                UserRole.ADMIN, Grade.FRESHMAN, College.IT_ENGINEERING, "미설정",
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

    private Long pendingBooking(Fixture fixture, LocalDate date, int startHour, int endHour) {
        return bookingService.create(new CreateFacilityBookingCommand(
                fixture.club().getId(), fixture.leader().getId(), fixture.facility().getId(),
                date, LocalTime.of(startHour, 0), LocalTime.of(endHour, 0), "정기 합주", null,
                FacilityBookingFixture.VALID_CONTACT_PHONE)).bookingId();
    }

    private List<Notification> notificationsOf(Long userId, NotificationType type) {
        return notificationRepository.findAll().stream()
                .filter(notification -> notification.getUserId().equals(userId)
                        && notification.getType() == type)
                .toList();
    }

    // ---------- tests ----------

    @Test
    @DisplayName("신청이 접수되면 ADMIN 전원에게 접수 알림이 남고, 신청 동아리 운영진에게는 남지 않는다")
    void submittedNotifiesAdmins() throws Exception {
        User admin = saveAdmin("총동연");
        Fixture fixture = fixture();

        pendingBooking(fixture, bookableDate(), 18, 20);

        List<Notification> adminNotifications =
                notificationsOf(admin.getId(), NotificationType.FACILITY_BOOKING_SUBMITTED);
        assertThat(adminNotifications).hasSize(1);
        assertThat(adminNotifications.get(0).getBody()).contains("커뮤니티룸(1)");
        assertThat(adminNotifications.get(0).getLinkUrl()).isEqualTo("/admin/facility-bookings");
        assertThat(notificationsOf(fixture.leader().getId(), NotificationType.FACILITY_BOOKING_SUBMITTED))
                .isEmpty();
    }

    @Test
    @DisplayName("승인되면 신청 동아리 운영진에게 승인 알림이 남고, 일반 부원에게는 남지 않는다")
    void approvedNotifiesOfficersOnly() throws Exception {
        Fixture fixture = fixture();
        User member = saveUser("일반부원");
        clubMemberRepository.save(ClubMember.asMember(fixture.club(), member));
        User admin = saveAdmin("총동연");
        Long bookingId = pendingBooking(fixture, bookableDate(), 18, 20);

        adminService.approve(admin.getId(), bookingId);

        List<Notification> leaderNotifications =
                notificationsOf(fixture.leader().getId(), NotificationType.FACILITY_BOOKING_APPROVED);
        assertThat(leaderNotifications).hasSize(1);
        assertThat(leaderNotifications.get(0).getLinkUrl())
                .isEqualTo("/manage/clubs/" + fixture.club().getId() + "/facility-bookings");
        assertThat(notificationsOf(member.getId(), NotificationType.FACILITY_BOOKING_APPROVED)).isEmpty();
    }

    @Test
    @DisplayName("거절되면 운영진 알림 본문에 거절 사유가 포함된다")
    void rejectedNotificationCarriesReason() throws Exception {
        Fixture fixture = fixture();
        User admin = saveAdmin("총동연");
        Long bookingId = pendingBooking(fixture, bookableDate(), 9, 10);

        adminService.reject(admin.getId(), bookingId, "시설 점검 기간입니다");

        List<Notification> rejected =
                notificationsOf(fixture.leader().getId(), NotificationType.FACILITY_BOOKING_REJECTED);
        assertThat(rejected).hasSize(1);
        assertThat(rejected.get(0).getBody()).contains("시설 점검 기간입니다");
    }

    @Test
    @DisplayName("충돌 전환은 신청 동아리 운영진과 ADMIN 양쪽에 알림을 남긴다")
    void conflictNotifiesOfficersAndAdmins() throws Exception {
        Fixture fixture = fixture();
        User admin = saveAdmin("총동연");
        Long bookingId = pendingBooking(fixture, bookableDate(), 11, 12);
        adminService.approve(admin.getId(), bookingId);

        adminService.markConflict(admin.getId(), bookingId, "문화팀 일정과 충돌");

        assertThat(notificationsOf(fixture.leader().getId(), NotificationType.FACILITY_BOOKING_CONFLICT))
                .hasSize(1)
                .first().satisfies(notification ->
                        assertThat(notification.getBody()).contains("문화팀 일정과 충돌"));
        assertThat(notificationsOf(admin.getId(), NotificationType.FACILITY_BOOKING_CONFLICT)).hasSize(1);
    }

    @Test
    @DisplayName("관리자가 확정 예약을 취소하면 운영진 알림 본문에 취소 사유가 포함된다")
    void adminCancelNotifiesOfficersWithReason() throws Exception {
        Fixture fixture = fixture();
        User admin = saveAdmin("총동연");
        Long bookingId = pendingBooking(fixture, bookableDate(), 13, 14);
        adminService.approve(admin.getId(), bookingId);
        adminService.confirmManually(admin.getId(), bookingId);

        adminService.cancel(admin.getId(), bookingId, "학교 측 사정으로 취소");

        List<Notification> cancelled =
                notificationsOf(fixture.leader().getId(), NotificationType.FACILITY_BOOKING_CANCELLED);
        assertThat(cancelled).hasSize(1);
        assertThat(cancelled.get(0).getBody()).contains("학교 측 사정으로 취소");
        // 확정 알림도 앞서 남아 있어야 한다 (수동 확정 경로)
        assertThat(notificationsOf(fixture.leader().getId(), NotificationType.FACILITY_BOOKING_CONFIRMED))
                .hasSize(1);
    }

    @Test
    @DisplayName("매칭 잡의 자동 확정도 운영진에게 확정 알림을 남긴다")
    void autoConfirmNotifiesOfficers() throws Exception {
        Fixture fixture = fixture();
        User admin = saveAdmin("총동연");
        LocalDate date = bookableDate();
        String clubName = clubRepository.findById(fixture.club().getId()).orElseThrow().getName();
        LocalDateTime generation = LocalDateTime.now();
        Long bookingId = pendingBooking(fixture, date, 18, 20);
        adminService.approve(admin.getId(), bookingId);
        facilityReservationRepository.save(FacilityReservation.create(fixture.facility().getId(),
                sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(18, 0), LocalTime.of(19, 0), clubName, false, generation));
        facilityReservationRepository.save(FacilityReservation.create(fixture.facility().getId(),
                sequence.getAndIncrement(), YearMonth.from(date), date,
                LocalTime.of(19, 0), LocalTime.of(20, 0), clubName, false, generation));
        FacilityMonthSnapshot snapshot = snapshotRepository.findByYearMonth(YearMonth.from(date))
                .orElseGet(() -> FacilityMonthSnapshot.create(YearMonth.from(date), generation,
                        CrawlSource.SCHEDULER, FetchStatus.FAILED, null));
        snapshot.recordSuccessful(generation, CrawlSource.SCHEDULER, FetchStatus.SUCCESS, null,
                List.of(fixture.facility().getId()));
        snapshotRepository.save(snapshot);

        boolean confirmed = matchingService.verifyAndConfirm(bookingId, clubName, Set.of(), Set.of());

        assertThat(confirmed).isTrue();
        assertThat(notificationsOf(fixture.leader().getId(), NotificationType.FACILITY_BOOKING_CONFIRMED))
                .hasSize(1);
    }

    @Test
    @DisplayName("승인된 예약을 확정하는 사이 다른 전이가 먼저 커밋되면 이전처럼 낙관 잠금 예외로 실패하고 확정 알림은 남지 않는다")
    void versionConflictBeforeCommitLeavesNoNotification() throws Exception {
        Fixture fixture = fixture();
        Long bookingId = pendingBooking(fixture, bookableDate(), 15, 16);
        adminService.approve(saveAdmin("총동연").getId(), bookingId);

        // 알림이 먼저 저장되고 예약 UPDATE 는 커밋의 flush 에서 나간다(운영진 조회는 flush 를 일으키지 않는다) — 거기서 난 충돌이
        // 알림까지 되돌리고, 매칭 잡이 잡는 예외 종류도 그대로여야 한다.
        assertThatThrownBy(() -> transactionTemplate.executeWithoutResult(status -> {
            FacilityBooking booking = facilityBookingRepository.findById(bookingId).orElseThrow();
            CompletableFuture.runAsync(() -> jdbcTemplate.update(
                    "UPDATE facility_booking SET version = version + 1 WHERE id = ?", bookingId)).join();
            booking.confirmManually(LocalDateTime.now());
            eventPublisher.publishEvent(new FacilityBookingConfirmedEvent(bookingId, fixture.club().getId(), 1L));
        })).isInstanceOf(ObjectOptimisticLockingFailureException.class);

        assertThat(notificationsOf(fixture.leader().getId(), NotificationType.FACILITY_BOOKING_CONFIRMED)).isEmpty();
    }

    @Test
    @DisplayName("받는 사람이 겹치는 두 작업이 예약 두 건의 알림을 서로 반대 순서로 저장해도 기다리거나 교착하지 않는다")
    void overlappingRecipientsInReverseOrderDoNotDeadlock(CapturedOutput output) throws Exception {
        List<Fixture> clubs = List.of(fixture(), fixture());
        List<Long> bookingIds = new ArrayList<>();
        for (Fixture club : clubs) {
            bookingIds.add(pendingBooking(club, bookableDate(), 15, 16));
        }
        CyclicBarrier firstSaved = new CyclicBarrier(2);

        List<CompletableFuture<Void>> works = Stream.of(List.of(0, 1), List.of(1, 0)).map(order ->
                CompletableFuture.runAsync(() -> transactionTemplate.executeWithoutResult(status -> {
                    for (int index : order) {
                        notificationListener.handleConfirmed(new FacilityBookingConfirmedEvent(
                                bookingIds.get(index), clubs.get(index).club().getId(), 1L + order.get(0)));
                        if (index == order.get(0)) {
                            awaitOther(firstSaved);
                        }
                    }
                }))).toList();
        for (CompletableFuture<Void> work : works) {
            work.get(10, TimeUnit.SECONDS);
        }

        for (Fixture club : clubs) {
            assertThat(notificationsOf(club.leader().getId(), NotificationType.FACILITY_BOOKING_CONFIRMED)).hasSize(2);
        }
        // 교착으로 끊긴 쪽도 한 건씩 다시 저장해 결과는 같아진다 — 다시 저장했다는 경고로 가려낸다.
        assertThat(output).doesNotContain("알림 묶음 저장 실패");
    }

    @Test
    @DisplayName("받는 사람의 회원 정보를 바꾸는 작업이 아직 커밋되지 않았어도 승인과 알림 저장은 기다리지 않는다")
    void approvalDoesNotWaitForRecipientRowLock() throws Exception {
        Fixture fixture = fixture();
        User admin = saveAdmin("총동연");
        Long bookingId = pendingBooking(fixture, bookableDate(), 15, 16);

        // 알림의 사용자 외래 키 검사(FOR KEY SHARE)가 이 잠금을 기다리면, 예약·시설 행을 쥔 승인이 회원 쪽 작업과 교착할 수 있다.
        transactionTemplate.executeWithoutResult(status -> {
            userRepository.findByIdForUpdate(fixture.leader().getId()).orElseThrow();
            jdbcTemplate.update("UPDATE users SET student_id = '29999999', phone = '010-9999-8888', deleted_at = NOW()"
                    + " WHERE id = ?", fixture.leader().getId());
            CompletableFuture.runAsync(() -> adminService.approve(admin.getId(), bookingId))
                    .orTimeout(10, TimeUnit.SECONDS).join();
        });

        assertThat(notificationsOf(fixture.leader().getId(), NotificationType.FACILITY_BOOKING_APPROVED)).hasSize(1);
    }

    private static void awaitOther(CyclicBarrier barrier) {
        try {
            barrier.await(10, TimeUnit.SECONDS);
        } catch (Exception failure) {
            throw new IllegalStateException(failure);
        }
    }
}
