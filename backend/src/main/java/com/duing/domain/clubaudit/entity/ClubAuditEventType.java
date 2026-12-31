package com.duing.domain.clubaudit.entity;

import java.util.Set;

/**
 * 동아리 운영 감사 이벤트 종류 (스펙 v2 4.1).
 *
 * <p>가입 링크 6종과 총동연 조치 3종, 회비 15종(V105), 시설 설정 1종(V116), 동아리 상태 2종(V127),
 * 회장 경로 개인정보 열람 2종(V128), 총동연 강제 폐기 1종(V129), 지원자 번호 열람 1종(V130),
 * 가입 요청자 번호 열람 1종(V131), 총동연의 등록 신청 명단 열람 1종(V143)이 있다.
 * 값을 추가할 때는 {@code club_audit_event.event_type} 의 CHECK 제약도
 * 마이그레이션으로 함께 갱신해야 한다(V102·V104·V105·V116·V127·V128·V129·V130·V131·V143).
 */
public enum ClubAuditEventType {

    /** 모집에 가입 링크를 처음 발급했다. */
    JOIN_LINK_CREATED,
    /** 기존 활성 링크를 폐기하고 새 링크를 발급했다 — 같은 트랜잭션에 구 링크의 REVOKED 가 함께 남는다. */
    JOIN_LINK_REGENERATED,
    /** 링크를 폐기했다 — 운영진 수동 폐기·재생성의 자동 폐기·모집 삭제의 자동 폐기 세 경로가 쓴다. */
    JOIN_LINK_REVOKED,
    /** 학생이 링크로 가입을 신청했다 — 이 이벤트만 actor 가 학생이다. */
    JOIN_REQUEST_CREATED,
    JOIN_REQUEST_APPROVED,
    /** 가입 요청을 거절했다 — 운영진 수동 거절과 "이미 가입된 회원" 자동 거절을 모두 포함한다. */
    JOIN_REQUEST_REJECTED,
    /** 총동연이 진행 중인 모집을 강제로 마감했다 — 사유(reason)가 함께 남는다. */
    RECRUITMENT_FORCE_CLOSED,
    /** 총동연이 지원서 상세를 열람했다 — 개인정보 열람 이력이 목적이라 열람마다 남긴다(중복 제거 없음). */
    APPLICATION_VIEWED,
    /** 운영진이 회비 정책을 만들었다. */
    FEE_POLICY_CREATED,
    /** 운영진이 회비 정책을 수정했다 — detail 에 금액 old/new 와 변경 필드 목록이 남는다. */
    FEE_POLICY_UPDATED,
    FEE_POLICY_DELETED,
    /**
     * 운영진이 청구를 일괄 발행했다 — 발행 액션 1회당 1건, detail 에 발행 건수·회차가 남는다.
     * 자동 발행 잡은 계측하지 않는다(스펙 §15 결정 4).
     */
    FEE_BILL_ISSUED,
    FEE_BILL_CANCELLED,
    /** 납부가 기록됐다 — 수기 기록과 BANK 매칭 생성 모두 포함, detail.autoMatched 로 구분한다. */
    FEE_PAYMENT_RECORDED,
    /** 납부가 정정(VOID)됐다 — 운영진 직접 정정과 매칭취소(unmatch) 경유 모두 포함, reason 에 정정 사유가 남는다. */
    FEE_PAYMENT_VOIDED,
    FEE_TX_MANUAL_MATCHED,
    FEE_TX_IGNORED,
    /**
     * 매칭이 취소됐다 — 연결 납부가 아직 활성이면 같은 트랜잭션에 FEE_PAYMENT_VOIDED 가 함께 남는다(엔티티 직접 void 경로라
     * 별도 기록, 스펙 §4). 청구 쪽에서 납부를 먼저 정정한 거래면 정정 감사는 그때 남은 1건뿐이고 이 이벤트만 더해진다.
     */
    FEE_TX_UNMATCHED,
    FEE_ACCOUNT_REGISTERED,
    FEE_ACCOUNT_UPDATED,
    FEE_ACCOUNT_DELETED,
    /** 총동연이 회비 감사 상세에 진입했다 — 열람 감사(상세 진입 1회 = 1건, 스펙 §15 결정 5). */
    FEE_ADMIN_DETAIL_VIEWED,
    /** 총동연이 회비 CSV 를 내려받았다(P2 예정 — CHECK 재작성을 아끼려 미리 등록). */
    FEE_ADMIN_CSV_DOWNLOADED,
    /** 총동연이 시설 기본 확보 시간 대상 설정을 변경했다(V116) — detail 에 before/after 스냅샷이 남는다. */
    SECURED_TARGET_CHANGED,
    /**
     * 총동연이 동아리 상태를 전이했다(V127) — detail 에 {"from","to"} 가 남고, REJECTED 로의 전이에만
     * reason 에 거절 사유가 남는다(그 외 전이는 null). 엔티티의 rejection_reason 은 덮어써지므로 이력은 이 행이 맡는다.
     */
    CLUB_STATUS_CHANGED,
    /** 총동연이 동아리를 폐쇄했다(V127) — reason 에 정규화된 폐쇄 사유. 폐쇄와 같은 트랜잭션이라 폐쇄 없는 행은 없다. */
    CLUB_CLOSED,
    /** 운영진이 멤버 원본 전화번호를 열람했다(V128, #754) — detail {"memberId","userId"}. 열람마다 남긴다(중복 제거 없음). */
    MEMBER_PHONE_VIEWED,
    /** 운영진이 멤버 명단을 내보냈다(V128, #754) — detail {"includePhone","scoped","count"}. 번호 포함 여부가 감사의 핵심이다. */
    MEMBER_LIST_EXPORTED,
    /**
     * 총동연이 가입 링크를 강제로 폐기했다(V129) — reason 에 폐기 사유(필수)가 남는다.
     * 운영진 수동 폐기({@link #JOIN_LINK_REVOKED})와 종류를 나누는 이유는 "누가 끊었는지"가 이력의 핵심이라
     * 행위자 id 만으로는 화면이 구분할 수 없기 때문이다. 모집 링크·부원 초대 둘 다 이 종류를 쓴다.
     */
    JOIN_LINK_FORCE_REVOKED,
    /**
     * 운영진이 지원자 원본 전화번호를 열람했다(V130) — detail {"applicationId","userId"}. 열람마다 남긴다(중복 제거 없음).
     * 부원 열람({@link #MEMBER_PHONE_VIEWED})과 종류를 나누는 이유는 대상이 지원서(아직 부원이 아님)라 참조 키가 다르기 때문이다.
     * 화면 라벨: "지원자 휴대폰 열람".
     */
    APPLICANT_PHONE_VIEWED,
    /**
     * 운영진이 가입 요청자의 원본 전화번호를 열람했다(V131) — detail {"joinRequestId","userId"}.
     * 열람마다 남긴다(중복 제거 없음). 지원자 열람({@link #APPLICANT_PHONE_VIEWED})·부원
     * 열람({@link #MEMBER_PHONE_VIEWED})과 종류를 나누는 이유는 대상이 가입 요청이라 참조 키가 다르기 때문이다.
     * 화면 라벨: "가입 요청자 휴대폰 열람".
     */
    JOIN_REQUEST_PHONE_VIEWED,
    /**
     * 총동연이 동아리 등록 신청의 명단·지도교수 정보를 열람했다(V143) — detail {"registrationId"}.
     * 값을 실어 보낸 조회마다 남긴다(중복 제거 없음). 파기됐거나 풀지 못해 싣지 않은 조회는 남기지 않는다.
     */
    CLUB_REGISTRATION_VIEWED;

    private static final Set<ClubAuditEventType> FEE_ACCOUNT_CHANGE_TYPES = Set.of(FEE_ACCOUNT_UPDATED, FEE_ACCOUNT_DELETED);

    /**
     * 수납 계좌가 바뀌거나 사라진 사건 — 최초 등록은 교체가 아니라 뺀다. 이상 징후 FA-08 과 총동연 주간 브리핑의
     * "입금 계좌를 바꾸거나 지운 동아리"가 같은 집합을 써야 해서 값 쪽에 둔다(isFeeMutation 과 같은 이유).
     */
    public static Set<ClubAuditEventType> feeAccountChangeTypes() {
        return FEE_ACCOUNT_CHANGE_TYPES;
    }

    /**
     * 회비 데이터를 실제로 바꾸는 이벤트인가 — 총동연 열람 2종은 아무것도 바꾸지 않아 제외한다.
     * 이상징후 버스트 판정(FA-06)과 대시보드 최근 변경 요약(스펙 §7.2)이 같은 기준을 써야 해서
     * 판정을 값 자체가 갖는다(양쪽에 집합을 복사하면 열람 종류가 늘 때 한쪽만 새 값을 세게 된다).
     */
    public boolean isFeeMutation() {
        return name().startsWith("FEE_")
                && this != FEE_ADMIN_DETAIL_VIEWED
                && this != FEE_ADMIN_CSV_DOWNLOADED;
    }
}
