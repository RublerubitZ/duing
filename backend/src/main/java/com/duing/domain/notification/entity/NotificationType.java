package com.duing.domain.notification.entity;

public enum NotificationType {
    RECRUITMENT_OPENED,
    RECRUITMENT_DEADLINE,
    INTERVIEW_SCHEDULED,
    INTERVIEW_UPDATED,
    INTERVIEW_CANCELLED,
    INTERVIEW_AVAILABILITY_REQUESTED,
    INTERVIEW_REMINDER,
    NOTICE_TARGETED,
    FEE_PAID_CONFIRMED,
    FEE_PARTIAL_PAYMENT_CONFIRMED,
    FEE_BILL_OVERDUE,
    FEE_BILL_ISSUED,
    FEE_BILL_DUE_SOON,
    FEDERATION_INQUIRY_RECEIVED,
    FEDERATION_INQUIRY_ANSWERED,
    FEDERATION_INQUIRY_CLOSED,
    FACILITY_BOOKING_SUBMITTED,
    FACILITY_BOOKING_APPROVED,
    FACILITY_BOOKING_REJECTED,
    FACILITY_BOOKING_CONFIRMED,
    FACILITY_BOOKING_CONFLICT,
    FACILITY_BOOKING_CANCELLED,
    APPLICATION_RECEIVED,
    APPLICATION_PENDING_REMINDER,
    EXTERNAL_RECRUITMENT_STILL_OPEN,
    /**
     * 동아리 등록 신청 접수(총동연 전원)·승인·반려(신청자) — 동아리 등록 신청 스펙 §7-4.
     * 저장 enum 이라 두 릴리스로 나눈다: 이 릴리스는 상수만 더하고(쓰는 코드 없음), 다음 릴리스에서 쓰기 시작한다.
     * 롤백 기준 이미지가 모르는 값을 읽으면 enum 변환 예외로 그 사용자의 알림 목록이 500 이 된다.
     */
    CLUB_REGISTRATION_RECEIVED,
    CLUB_REGISTRATION_APPROVED,
    CLUB_REGISTRATION_REJECTED,
    /**
     * 지원 결과가 정해짐(지원자) — 합격·불합격은 알림에 적지 않는다.
     * 위와 같은 이유로 두 릴리스로 나눈다: 이 릴리스는 상수만 더하고(쓰는 코드 없음), 이 릴리스가 운영에 나간 뒤에 쓰기 시작한다.
     */
    APPLICATION_RESULT,
    /**
     * 찜했거나 속한 동아리의 새 공개 행사 / 총동연이 동아리 홍보글·배너를 고치거나 내리거나 지움(운영진).
     * 위와 같은 이유로 두 릴리스로 나눈다: 이 릴리스는 상수만 더하고(쓰는 코드 없음), 이 릴리스가 운영에 나간 뒤에 쓰기 시작한다.
     */
    CLUB_PUBLIC_EVENT,
    CLUB_PROMOTION_MODERATED
}
