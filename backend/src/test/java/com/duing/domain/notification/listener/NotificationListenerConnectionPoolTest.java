package com.duing.domain.notification.listener;

import static org.assertj.core.api.Assertions.assertThat;

import com.duing.common.IntegrationTestBase;
import com.duing.common.TestcontainersConfiguration;
import com.duing.common.fixture.ClubStaffFixture;
import com.duing.common.fixture.ClubStaffFixture.Staff;
import com.duing.common.fixture.FacilityBookingFixture;
import com.duing.common.fixture.FeeBillFixture;
import com.duing.common.fixture.FeePolicyFixture;
import com.duing.common.fixture.UserFixture;
import com.duing.domain.club.repository.ClubRepository;
import com.duing.domain.clubmember.repository.ClubMemberRepository;
import com.duing.domain.clubregistration.event.ClubRegistrationResult;
import com.duing.domain.clubregistration.event.ClubRegistrationReviewedEvent;
import com.duing.domain.clubregistration.event.ClubRegistrationSubmittedEvent;
import com.duing.domain.facility.entity.Facility;
import com.duing.domain.facility.repository.FacilityRepository;
import com.duing.domain.facilitybooking.entity.FacilityBooking;
import com.duing.domain.facilitybooking.repository.FacilityBookingRepository;
import com.duing.domain.favorite.entity.ClubFavorite;
import com.duing.domain.favorite.repository.ClubFavoriteRepository;
import com.duing.domain.fee.entity.FeeBill;
import com.duing.domain.fee.entity.FeeStatus;
import com.duing.domain.fee.repository.FeeBillRepository;
import com.duing.domain.fee.repository.FeePolicyRepository;
import com.duing.domain.notification.event.FacilityBookingApprovedEvent;
import com.duing.domain.notification.event.FacilityBookingCancelledEvent;
import com.duing.domain.notification.event.FacilityBookingConfirmedEvent;
import com.duing.domain.notification.event.FacilityBookingConflictEvent;
import com.duing.domain.notification.event.FacilityBookingRejectedEvent;
import com.duing.domain.notification.event.FacilityBookingSubmittedEvent;
import com.duing.domain.notification.event.FederationInquiryAnsweredEvent;
import com.duing.domain.notification.event.FederationInquiryClosedEvent;
import com.duing.domain.notification.event.FederationInquiryReceivedEvent;
import com.duing.domain.notification.event.FeeBillsIssuedEvent;
import com.duing.domain.notification.event.FeePaymentConfirmedEvent;
import com.duing.domain.notification.event.RecruitmentOpenedEvent;
import com.duing.domain.notification.repository.NotificationRepository;
import com.duing.domain.user.entity.User;
import com.duing.domain.user.repository.UserRepository;
import java.time.Duration;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.ArrayList;
import java.util.List;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.TimeUnit;
import java.util.stream.IntStream;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.params.ParameterizedTest;
import org.junit.jupiter.params.provider.EnumSource;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.context.annotation.Import;
import org.springframework.test.annotation.DirtiesContext;
import org.springframework.transaction.support.TransactionTemplate;

/**
 * 연결 풀(운영과 같은 10개)보다 많은 작업이 동시에 커밋돼도 알림 때문에 서로의 연결을 기다리지 않는지 본다.
 * 작업들이 연결을 하나씩 모두 쥔 뒤에 커밋을 시작한다 — 알림이 연결을 하나 더 요구하면 그 자리에서 함께 멈추고,
 * 3초 뒤 연결 대기 시간이 다 돼 작업이 실패하거나 알림이 빠진다.
 */
@Import(TestcontainersConfiguration.class)
@SpringBootTest(properties = {
        "spring.datasource.hikari.maximum-pool-size=" + NotificationListenerConnectionPoolTest.POOL_SIZE,
        "spring.datasource.hikari.connection-timeout=3000"
})
@DirtiesContext
class NotificationListenerConnectionPoolTest extends IntegrationTestBase {

    static final int POOL_SIZE = 10;
    private static final int SIMULTANEOUS_WORKS = 20;
    private static final LocalDate BILLING_START = LocalDate.of(2026, 9, 1);
    private static final LocalDateTime REVIEWED_AT = LocalDateTime.of(2026, 9, 1, 10, 0);

    @Autowired private ApplicationEventPublisher eventPublisher;
    @Autowired private TransactionTemplate transactionTemplate;
    @Autowired private NotificationRepository notificationRepository;
    @Autowired private ClubRepository clubRepository;
    @Autowired private ClubMemberRepository clubMemberRepository;
    @Autowired private UserRepository userRepository;
    @Autowired private FacilityRepository facilityRepository;
    @Autowired private FacilityBookingRepository facilityBookingRepository;
    @Autowired private ClubFavoriteRepository clubFavoriteRepository;
    @Autowired private FeePolicyRepository feePolicyRepository;
    @Autowired private FeeBillRepository feeBillRepository;

    private final ExecutorService workers = Executors.newFixedThreadPool(SIMULTANEOUS_WORKS);
    private Staff staff;
    private Facility facility;

    /** 알림을 만드는 작업 종류와 그 작업 한 번에 알림을 받는 사람 수(관리자 1명·운영진 2명·찜한 학생 1명). */
    enum Work {
        BOOKING_SUBMITTED(1), BOOKING_APPROVED(2), BOOKING_REJECTED(2), BOOKING_CONFIRMED(2), BOOKING_CONFLICT(3),
        BOOKING_CANCELLED(2), INQUIRY_RECEIVED(1), INQUIRY_ANSWERED(1), INQUIRY_CLOSED(1), REGISTRATION_RECEIVED(1),
        REGISTRATION_REVIEWED(1), BILLS_ISSUED(1), PAYMENT_CONFIRMED(1), RECRUITMENT_OPENED(1);

        private final int recipientCount;

        Work(int recipientCount) {
            this.recipientCount = recipientCount;
        }
    }

    @BeforeEach
    void setUp() {
        userRepository.save(UserFixture.admin());
        staff = ClubStaffFixture.saveWithStaff(clubRepository, userRepository, clubMemberRepository);
        facility = facilityRepository.save(Facility.create(1, "커뮤니티룸", "1503호", 0));
        clubFavoriteRepository.save(ClubFavorite.create(userRepository.save(UserFixture.unique()), staff.club()));
    }

    @AfterEach
    void shutDownWorkers() {
        workers.shutdownNow();
    }

    @ParameterizedTest(name = "{0}")
    @EnumSource(Work.class)
    @DisplayName("같은 작업 20건이 동시에 커밋돼도 연결을 기다리지 않고 끝나며 알림이 모두 남는다")
    void simultaneousSameWorksDoNotStarve(Work work) throws Exception {
        commitTogether(IntStream.range(0, SIMULTANEOUS_WORKS).mapToObj(index -> work).toList());
    }

    @Test
    @DisplayName("서로 다른 작업 12건이 동시에 커밋돼도 연결을 기다리지 않고 끝나며 알림이 모두 남는다")
    void simultaneousMixedWorksDoNotStarve() throws Exception {
        commitTogether(List.of(Work.values()).subList(0, 12));
    }

    private void commitTogether(List<Work> works) throws Exception {
        List<Object> events = IntStream.range(0, works.size()).mapToObj(index -> eventOf(works.get(index), index)).toList();
        CountDownLatch allConnectionsHeld = new CountDownLatch(POOL_SIZE);
        long startedAt = System.nanoTime();

        List<Future<?>> commits = new ArrayList<>();
        for (Object event : events) {
            commits.add(workers.submit(() -> transactionTemplate.executeWithoutResult(transactionStatus -> {
                eventPublisher.publishEvent(event);
                allConnectionsHeld.countDown();
                awaitQuietly(allConnectionsHeld);
            })));
        }
        for (Future<?> commit : commits) {
            commit.get(60, TimeUnit.SECONDS);
        }

        assertThat(Duration.ofNanos(System.nanoTime() - startedAt)).isLessThan(Duration.ofSeconds(10));
        assertThat(notificationRepository.count())
                .isEqualTo(works.stream().mapToLong(work -> work.recipientCount).sum());
    }

    private static void awaitQuietly(CountDownLatch latch) {
        try {
            latch.await(20, TimeUnit.SECONDS);
        } catch (InterruptedException interrupted) {
            Thread.currentThread().interrupt();
        }
    }

    private Object eventOf(Work work, int index) {
        long id = index + 1L;
        Long clubId = staff.club().getId();
        User student = staff.member();
        return switch (work) {
            case BOOKING_SUBMITTED -> new FacilityBookingSubmittedEvent(saveBooking(index), clubId);
            case BOOKING_APPROVED -> new FacilityBookingApprovedEvent(saveBooking(index), clubId, id);
            case BOOKING_REJECTED -> new FacilityBookingRejectedEvent(saveBooking(index), clubId, id, "사유");
            case BOOKING_CONFIRMED -> new FacilityBookingConfirmedEvent(saveBooking(index), clubId, id);
            case BOOKING_CONFLICT -> new FacilityBookingConflictEvent(saveBooking(index), clubId, id, "충돌");
            case BOOKING_CANCELLED -> new FacilityBookingCancelledEvent(saveBooking(index), clubId, id, "사유");
            case INQUIRY_RECEIVED -> new FederationInquiryReceivedEvent(id, "문의");
            case INQUIRY_ANSWERED -> new FederationInquiryAnsweredEvent(id, student.getId(), "문의", id);
            case INQUIRY_CLOSED -> new FederationInquiryClosedEvent(id, student.getId(), "문의", null);
            case REGISTRATION_RECEIVED -> new ClubRegistrationSubmittedEvent(id, clubId, "동아리");
            case REGISTRATION_REVIEWED -> new ClubRegistrationReviewedEvent(id, clubId, student.getId(), "동아리",
                    ClubRegistrationResult.APPROVED, REVIEWED_AT);
            case BILLS_ISSUED -> issuedBillsEvent(clubId, student);
            case PAYMENT_CONFIRMED ->
                    new FeePaymentConfirmedEvent(student.getId(), id, "2026-09", FeeStatus.PAID, 0, id, false);
            case RECRUITMENT_OPENED -> new RecruitmentOpenedEvent(id, clubId, "동아리", "모집", null);
        };
    }

    private Long saveBooking(int index) {
        return facilityBookingRepository.save(FacilityBooking.request(facility.getId(), staff.club().getId(),
                staff.leader().getId(), BILLING_START.plusDays(index), LocalTime.of(18, 0), LocalTime.of(20, 0),
                "정기 합주", 5, FacilityBookingFixture.VALID_CONTACT_PHONE)).getId();
    }

    private FeeBillsIssuedEvent issuedBillsEvent(Long clubId, User billedUser) {
        Long policyId = feePolicyRepository.save(FeePolicyFixture.monthly(clubId)).getId();
        FeeBill bill = feeBillRepository.save(
                FeeBillFixture.withStatus(clubId, billedUser.getId(), policyId, "2026-09", FeeStatus.PENDING));
        return new FeeBillsIssuedEvent(clubId, "동아리", policyId, bill.getBillingPeriod(), BILLING_START, bill.getDueDate());
    }
}
