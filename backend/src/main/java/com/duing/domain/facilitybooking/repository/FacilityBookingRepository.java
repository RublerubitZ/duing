package com.duing.domain.facilitybooking.repository;

import com.duing.domain.facilitybooking.entity.BookingStatus;
import com.duing.domain.facilitybooking.entity.FacilityBooking;
import jakarta.persistence.LockModeType;
import java.time.LocalDate;
import java.time.LocalDateTime;
import java.time.LocalTime;
import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

public interface FacilityBookingRepository
        extends JpaRepository<FacilityBooking, Long>, FacilityBookingRepositoryCustom {

    /** 시설·날짜·시간 겹침(반개구간) 조회 — 가용성/신청 검증용. 경계 접촉(끝==시작)은 겹침 아님. */
    @Query("SELECT b FROM FacilityBooking b "
            + "WHERE b.facilityId = :facilityId AND b.reservationDate = :date "
            + "AND b.status IN :statuses "
            + "AND b.startTime < :endTime AND b.endTime > :startTime")
    List<FacilityBooking> findOverlapping(@Param("facilityId") Long facilityId,
                                          @Param("date") LocalDate date,
                                          @Param("statuses") Collection<BookingStatus> statuses,
                                          @Param("startTime") LocalTime startTime,
                                          @Param("endTime") LocalTime endTime);

    /** 같은 동아리의 시간 겹침 신청(중복 신청 차단용). */
    @Query("SELECT b FROM FacilityBooking b "
            + "WHERE b.clubId = :clubId AND b.reservationDate = :date "
            + "AND b.status IN :statuses "
            + "AND b.startTime < :endTime AND b.endTime > :startTime")
    List<FacilityBooking> findClubOverlapping(@Param("clubId") Long clubId,
                                              @Param("date") LocalDate date,
                                              @Param("statuses") Collection<BookingStatus> statuses,
                                              @Param("startTime") LocalTime startTime,
                                              @Param("endTime") LocalTime endTime);

    List<FacilityBooking> findByFacilityIdAndReservationDateBetweenAndStatusIn(
            Long facilityId, LocalDate startDate, LocalDate endDate, Collection<BookingStatus> statuses);

    /** 학교 제출 준비 전 시설 조회(제출 스펙 §5.1 v3) — 기간·상태 조건, 시설 무제한. */
    List<FacilityBooking> findByReservationDateBetweenAndStatusIn(
            LocalDate startDate, LocalDate endDate, Collection<BookingStatus> statuses);

    /** 자동 매칭 대상 조회 — 특정 상태(APPROVED)·예약일 구간의 신청 전체. */
    List<FacilityBooking> findByStatusAndReservationDateBetween(
            BookingStatus status, LocalDate startDate, LocalDate endDate);

    /** 활성 신청 상한 집계 — 예약일이 지난 신청은 처리되지 않은 채 남아 있어도 자리를 차지하지 않게 기준일부터 센다. */
    long countByClubIdAndStatusInAndReservationDateGreaterThanEqual(
            Long clubId, Collection<BookingStatus> statuses, LocalDate fromDate);

    List<FacilityBooking> findByClubIdOrderByCreatedAtDesc(Long clubId);

    List<FacilityBooking> findByClubIdAndStatusOrderByCreatedAtDesc(Long clubId, BookingStatus status);

    Optional<FacilityBooking> findByIdAndClubId(Long id, Long clubId);

    /** 관리자 대시보드 카운트(§5.5) — 상태별 전체 건수. */
    long countByStatus(BookingStatus status);

    // 관리자 콘솔 미처리 건수 — 조치가 필요한 상태가 둘(승인 대기·충돌)이라 In 으로 받는다.
    long countByStatusIn(Collection<BookingStatus> statuses);

    /** 처리 대기 추이 — 최근 접수(감사 created_at, system regime). 예약은 동아리 신청 경로 하나로만 생긴다. */
    long countByCreatedAtGreaterThanEqual(LocalDateTime since);

    /**
     * 처리 대기 추이 — 최근 처리(승인·반려 decided_at). decided_at 은 now(seoulClock) 으로 기록돼 <b>seoul regime</b> 이다 —
     * 기준 시각도 LocalDateTime.now(clock) 으로 만든다(systemNow 를 쓰면 prod 에서 창이 9시간 넓어진다).
     * 충돌 뒤 재승인은 decided_at 이 덮여 다시 처리로 센다.
     */
    long countByDecidedAtGreaterThanEqual(LocalDateTime since);

    /** 주간 브리핑 — 기간 접수(감사 created_at, system regime). from 포함·to 미만. */
    long countByCreatedAtGreaterThanEqualAndCreatedAtLessThan(LocalDateTime from, LocalDateTime to);

    /**
     * 주간 브리핑 — 기간 처리(승인·반려 decided_at). decided_at 은 <b>seoul regime</b> 이라 KST 벽시계 경계를 받는다.
     * 충돌 뒤 재승인은 decided_at 이 덮여 다시 센다(홈 처리 대기 추이와 같다). from 포함·to 미만.
     */
    long countByDecidedAtGreaterThanEqualAndDecidedAtLessThan(LocalDateTime from, LocalDateTime to);

    /**
     * 오늘 접수(생성) 건수 — 상태 무관(처리 완료돼도 오늘 접수는 접수). createdAt 은 JPA 감사가 저장 존(JVM 기본)
     * 으로 기록하므로, 호출부가 KST 하루 경계를 같은 저장 존 LocalDateTime 으로 변환해 넘긴다(§9.7·§5.3).
     */
    long countByCreatedAtBetween(LocalDateTime from, LocalDateTime to);

    /** 이달 확정 건수 — 예약일(reservationDate) 기준 월 구간. */
    long countByStatusAndReservationDateBetween(BookingStatus status, LocalDate from, LocalDate to);

    /** 가장 오래 대기 중인 APPROVED — decidedAt 최소(최고령). 대기 경과일 계산용. */
    Optional<FacilityBooking> findFirstByStatusOrderByDecidedAtAsc(BookingStatus status);

    /** 가장 오래된 PENDING — createdAt 최소(최고령). 승인 대기 경과일 계산용(§9.7). */
    Optional<FacilityBooking> findFirstByStatusOrderByCreatedAtAsc(BookingStatus status);

    /** 학교 제출 생성의 중복 방지 직렬화(제출 스펙 §4) — ID 오름차순 잠금으로 상호 데드락을 차단한다. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("SELECT b FROM FacilityBooking b WHERE b.id IN :bookingIds ORDER BY b.id ASC")
    List<FacilityBooking> findAllByIdInForUpdate(@Param("bookingIds") Collection<Long> bookingIds);

    /**
     * 탈퇴 후 보관기간(cutoff)을 넘긴 신청자의 대표 연락처를 비운다 — 예약 이력은 남긴다. soft-delete 된 예약도 대상이라
     * nativeQuery 를 쓴다. 빈 문자열은 V85 이전 신청과 같은 '없음' 표현이라 조회가 그대로 처리한다.
     * version+1 은 동시에 진행 중인 상태 변경(전 컬럼 UPDATE)이 지운 번호를 되살리지 못하게 한다.
     */
    @Modifying(clearAutomatically = true)
    @Query(value = """
            UPDATE facility_booking booking
               SET contact_phone = '',
                   version = version + 1
              FROM users applicant
             WHERE applicant.id = booking.applicant_id
               AND applicant.deleted_at < :withdrawnCutoff
               AND booking.contact_phone <> ''
            """, nativeQuery = true)
    int clearContactPhonesOfWithdrawnApplicants(@Param("withdrawnCutoff") LocalDateTime withdrawnCutoff);
}
