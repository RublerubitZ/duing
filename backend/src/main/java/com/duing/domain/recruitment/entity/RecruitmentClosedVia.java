package com.duing.domain.recruitment.entity;

/**
 * 모집이 어느 경로로 닫혔는지(V141 closed_via, #1583). 마감한 사람은 {@code Recruitment.closedById} 에 따로 남는다.
 *
 * <p>값을 늘릴 때는 두 릴리스로 나눈다 — 1차 릴리스에 상수만 추가(쓰는 코드 없음), 2차 릴리스에서 쓰기 시작한다.
 * 롤백 기준 이미지가 모르는 값을 읽으면 enum 변환 예외로 그 모집이 든 목록·상세가 500 이 된다.
 */
public enum RecruitmentClosedVia {
    /** 운영진 수동 마감 — 마감한 운영진. */
    MANAGER,
    /** 총동연 강제 마감 — 처리한 총동연(사유는 club_audit_event RECRUITMENT_FORCE_CLOSED). */
    ADMIN_FORCE,
    /** 자동 마감(종료일 다음 날부터 7일 경과) — 마감한 사람 없음. */
    AUTO,
    /** 새 모집 등록 때 만료-OPEN 정리 — 새 모집을 만든 운영진. */
    NEW_RECRUITMENT,
    /** 동아리 운영 중단 일괄 마감 — 상태를 바꾼 총동연. */
    CLUB_DEACTIVATION,
    /** 동아리 폐쇄 — 폐쇄한 총동연. 모집은 같은 트랜잭션에서 soft-delete 되어 화면에는 나오지 않는다. */
    CLUB_CLOSURE
}
