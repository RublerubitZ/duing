import type { ClubCategory, ClubStatus } from './club';
import type { College, Grade } from './user';
import type { ClubMemberRole } from './clubmember';
import type { IsoInstantString } from './datetime';
import type { ApplicationMode, RecruitmentDisplayStatus, RecruitmentStatus } from './recruitment';
import type { UserRole } from './user';

/**
 * GET /admin/clubs 응답 행. 학생 측 ClubSummary 와 동일 필드 + leader 정보가 left join 으로 펼쳐진다.
 * 데이터 정합이 깨져 leader 가 없는 동아리는 leader* 필드가 null 로 내려간다.
 */
export type AdminClubSummary = {
  id: number;
  name: string;
  category: ClubCategory;
  division: string | null;
  college: College | null;
  logoUrl: string | null;
  status: ClubStatus;
  tags: string[];
  leaderId: number | null;
  leaderName: string | null;
  leaderStudentId: string | null;
  centralClub: boolean;
  // 기본 확보 시간 대상(시설 크롤 자동 분류 정책) — ON 이면 이 동아리의 크롤 예약이 BASIC_SECURED_TIME 으로
  // 분류되어 해당 시간대의 예약 차단이 해제된다(비차단 전환 2026-08-27).
  facilitySecuredTimeTarget: boolean;
  rejectionReason: string | null;
  statusChangedAt: string | null;
  statusChangedByName: string | null;
  /** 승인 대기에 들어온 시각(승인 대기가 아니면 null). 필드가 없으면 옛 백엔드 — 총동연 홈이 '시각 모름'으로 물러선다. */
  pendingSince?: string | null;
  /**
   * 운영 중단 동아리의 남은 결과 미정 지원서 수(제출·보류·면접 대기, 삭제된 모집 제외, 0 포함). 운영 중단이 아니면 null.
   * 필드가 없으면 옛 백엔드 — 화면은 건수·정리 버튼·홈 대기열 행을 그리지 않는다.
   */
  undecidedApplicationCount?: number | null;
  /** 운영 중단 동아리의 남은 대기 가입 신청 수(0 포함). 운영 중단이 아니면 null, 필드가 없으면 옛 백엔드. */
  pendingJoinRequestCount?: number | null;
  /**
   * 신호 목록(signal 을 보낸 요청)의 행 재료. signal 을 보냈으면 객체, 아니면 null.
   * 키가 없으면 신호를 모르는 옛 백엔드다 — 목록 화면은 롤백 가드로 물러선다(null 과 구분한다).
   */
  signalDetail?: AdminClubSignalDetail | null;
  /**
   * 학생 등록 신청으로 만든 동아리면 신청 당시 회원 수, 아니면 null(복호화하지 않은 값만). 키가 없으면 옛 백엔드 —
   * 목록은 배지 없이 기존 승인·거절 버튼을 그린다. 선택 필드라 이 타입을 만드는 테스트 픽스처를 고치지 않아도 된다.
   */
  registration?: { memberCount: number } | null;
};

// === 시설 예약 오픈일(총동연) — 시설별 booking_open_date ===

/** GET /admin/facilities 행. 활성 시설 + 오픈일(null = 닫힘, 아직 신청을 받지 않음). */
export type AdminFacility = {
  id: number;
  roomName: string;
  location: string | null;
  bookingOpenDate: string | null; // yyyy-MM-dd, null = 닫힘
  bookingCloseDate: string | null; // yyyy-MM-dd, null = 상한 없음(익월 말일까지)
};

/**
 * PATCH /admin/facilities[/{id}]/booking-open-date 바디. 부분 갱신이 아니라 바디가 곧 새 상태이므로
 * 두 키를 항상 함께 보낸다 — 오픈일 null 이면 닫기, 마감일 null 이면 상한 없음(익월 말일까지).
 */
export type UpdateFacilityBookingOpenDatePayload = {
  bookingOpenDate: string | null;
  bookingCloseDate: string | null;
};

// === 어드민 크롤 예약 현황(전면 차단 설계 §3.6) — 그룹 단위 페이징 ===

export type AdminCrawlGroupBy = 'CLUB' | 'FACILITY' | 'FACILITY_DATE';

/** 크롤 예약=차단, 기본 확보 시간=비차단(신청 가능) — 배지는 그 구분 표시다(BASIC_SECURED_TIME=총동연 지정 대상). */
export type AdminCrawlClassification = 'CRAWLED_RESERVATION' | 'BASIC_SECURED_TIME';

export type AdminCrawlReservation = {
  reservationId: number;
  facilityId: number;
  facilityName: string | null;
  organizationName: string;
  reservationDate: string; // yyyy-MM-dd
  startTime: string; // HH:mm
  endTime: string; // HH:mm
  classification: AdminCrawlClassification;
  matchedClubId?: number;
  matchedClubName?: string;
  crawledAt: string; // ISO datetime — 행 내용 마지막 변경 시각(차등 반영: 내용 동일 시 미갱신). 수집 시각이 아니다
};

export type AdminCrawlReservationGroup = {
  groupType: 'CLUB' | 'EXTERNAL' | 'FACILITY' | 'FACILITY_DATE';
  clubId?: number;
  facilitySecuredTimeTarget?: boolean;
  facilityId?: number;
  reservationDate?: string;
  title: string;
  reservations: AdminCrawlReservation[];
};

export type AdminCrawlReservationParams = {
  yearMonth?: string; // yyyy-MM, 직전 월·당월·익월만 허용
  facilityId?: number;
  groupBy?: AdminCrawlGroupBy;
  q?: string; // 단체명 부분 일치(공백·꼬리 괄호 무시, BE 가 정규화) — 빈 값은 보내지 않는다
  page?: number;
  size?: number;
};

export type AdminClubSearchParams = {
  status?: ClubStatus;
  /** true 면 운영 중단 동아리 중 남은 미결이 있는 곳만(status 와 함께 걸린다). 옛 백엔드는 모르는 파라미터라 무시한다. */
  needsPendingCleanup?: boolean;
  /** 신호 필터 — 운영 중 조건을 품고 다른 조건과 모두 건다. 옛 백엔드는 모르는 파라미터라 무시한다(목록의 롤백 가드가 받는다). */
  signal?: AdminClubSignal;
  category?: ClubCategory;
  division?: string;
  keyword?: string;
  page?: number;
  size?: number;
  sort?: string;
};

/** POST /admin/clubs/{clubId}/pending-cleanup 응답 — 실제로 불합격·거절 처리한 건수(두 번째 실행은 0·0). */
export type AdminClubPendingCleanupResult = {
  rejectedApplicationCount: number;
  rejectedJoinRequestCount: number;
};

/** 총동연 동아리 목록 신호(요청 전용 — 서버는 저장하지 않는다). 신호 이름·묶음은 apps/web clubs/_lib/clubSignals.ts 한 곳에서 정한다. */
export type AdminClubSignal = 'RESULT_WAITING' | 'JOIN_REQUEST_WAITING' | 'NO_RECORD' | 'OPERATOR_INACTIVE';

/**
 * 신호 목록 행의 재료. 신호와 무관한 하위 레코드는 null 이고(NO_RECORD·OPERATOR_INACTIVE 는 둘 다 null),
 * 행 조회와 재료 조회 사이에 처리돼 재료가 없으면 그 하위 레코드도 null 이다 — 화면은 경과일이 8일 이상이라고 가정하지 않는다.
 */
export type AdminClubSignalDetail = {
  /** 운영진(회장·임원) 세션 사용·로그인 중 늦은 시각(ISO Instant). 기록이 없으면 null. */
  operatorsLastActiveAt: IsoInstantString | null;
  resultWaiting: {
    oldestRecruitmentId: number;
    oldestRecruitmentTitle: string;
    /** 그 동아리 신호 모집 중 가장 이른 끝난 날 — KST 날짜 'YYYY-MM-DD' */
    oldestEndedOn: string;
    /** 그 동아리 신호 모집 수 */
    recruitmentCount: number;
    /** 그 동아리 신호 모집들의 결과 미확정 지원 합(지원서 단위) */
    applicationCount: number;
  } | null;
  joinRequestWaiting: {
    /** 그 동아리 대기 신청 전부(7일 안 신청 포함) */
    requestCount: number;
    oldestRequestedAt: IsoInstantString;
  } | null;
};

/** 계정 상태. SUSPENDED 는 로그인·API 접근이 차단된 이용 정지이며 탈퇴와 별개다. */
export type UserStatus = 'ACTIVE' | 'SUSPENDED';

/** 회원 상세의 조치 이력 종류. 백엔드 AdminUserAction 과 1:1. */
export type AdminUserActionType =
  | 'ACCOUNT_SUSPENDED'
  | 'ACCOUNT_UNSUSPENDED'
  | 'FORCE_LOGOUT'
  | 'ADMIN_NOTE_UPDATED'
  | 'PHONE_VIEW'
  | 'ADMIN_ROLE_GRANTED'
  | 'ADMIN_ROLE_REVOKED';

/**
 * GET /admin/users 응답 행. 비밀번호 해시·전화번호 등 민감 필드는 의도적으로 빠져있다.
 *
 * grade·college·major 는 동명이인 식별용이다. 원값(enum)으로 내려오며 한글 라벨은
 * GRADE_DISPLAY_NAME·COLLEGE_DISPLAY_NAME 으로 붙인다. major 는 자유 입력이라 빈 문자열일 수 있다.
 */
export type AdminUserSearchResult = {
  id: number;
  studentId: string;
  name: string;
  role: UserRole;
  grade: Grade;
  college: College;
  major: string;
  /** 배포 전환기의 구 백엔드 응답에는 없을 수 있다 — 없으면 화면이 뱃지를 렌더하지 않는다. */
  status?: UserStatus;
};

export type AdminUserSearchParams = {
  /** 선택 — 생략하면 전체를 대상으로 한다(정지 회원만 훑는 경로). */
  q?: string;
  status?: UserStatus;
  role?: UserRole;
  page?: number;
  size?: number;
  sort?: string;
};

export type AdminUserClub = {
  clubId: number;
  clubName: string;
  role: ClubMemberRole;
  joinedAt: string;
};

export type AdminUserActionLogEntry = {
  action: AdminUserActionType;
  actorName: string | null;
  reason: string | null;
  at: string;
};

/** GET /admin/users/{userId} 응답. 시각은 전부 ISO 8601 절대시각(백엔드가 존 변환을 끝냈다). */
export type AdminUserDetail = {
  id: number;
  name: string;
  studentId: string;
  grade: Grade;
  college: College;
  major: string;
  role: UserRole;
  maskedPhone: string;
  phoneVerified: boolean;
  phoneVerifiedAt: string | null;
  /** 프론트가 백엔드보다 먼저 배포되면 값이 없다 — 그때는 표시를 생략한다. */
  kakaoLinked?: boolean;
  status: UserStatus;
  createdAt: string;
  /** null 이면 "기록 없음" — 기존 회원은 백필하지 않았다. */
  lastLoginAt: string | null;
  adminNote: string | null;
  adminNoteUpdatedAt: string | null;
  adminNoteUpdatedBy: string | null;
  clubs: AdminUserClub[];
  /** 개인정보 열람(PHONE_VIEW)은 서버가 제외하고 내려준다. */
  recentActions: AdminUserActionLogEntry[];
  /** 요청자가 설정된 단 한 명의 역할 관리자이고 대상이 본인이 아닐 때만 true. */
  roleChangeAllowed: boolean;
};

export type AdminUserPhone = { phone: string };

export type ChangeUserStatusPayload = { status: UserStatus; reason: string };

export type ChangeUserRolePayload = { role: UserRole };

/** 비우려면 빈 문자열을 보낸다 — 백엔드가 null 을 거부한다. */
export type UpdateAdminNotePayload = { note: string };

export type ReportTargetType = 'CLUB' | 'RECRUITMENT';
export type ReportStatus = 'PENDING' | 'RESOLVED' | 'DISMISSED';
export type ReportReasonCode = 'SPAM' | 'FRAUD' | 'INAPPROPRIATE' | 'IMPERSONATION' | 'OTHER';

export type AdminReportSummary = {
  id: number;
  targetType: ReportTargetType;
  targetId: number;
  targetLabel: string;
  reasonCode: ReportReasonCode;
  status: ReportStatus;
  createdAt: string;
};

export type AdminReportUserRef = { id: number; name: string };

export type AdminReportDetail = {
  id: number;
  reporter: AdminReportUserRef | null;
  targetType: ReportTargetType;
  targetId: number;
  targetLabel: string;
  reasonCode: ReportReasonCode;
  detail: string;
  status: ReportStatus;
  actionNote: string | null;
  handledBy: AdminReportUserRef | null;
  handledAt: string | null;
  createdAt: string;
};

export type AdminReportSearchParams = {
  status?: ReportStatus;
  targetType?: ReportTargetType;
  page?: number;
  size?: number;
  sort?: string;
};

export type ProcessReportPayload = {
  status: Exclude<ReportStatus, 'PENDING'>;
  actionNote?: string;
};

export type SubmitReportPayload = {
  targetType: ReportTargetType;
  targetId: number;
  reasonCode: ReportReasonCode;
  detail?: string;
};

// ─── 회장 승계 ───────────────────────────────────────────────────────────────

export type SuccessionStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type ClubMemberEventType =
  | 'ROLE_CHANGED'
  | 'LEADER_TRANSFERRED'
  | 'LEFT'
  | 'REMOVED'
  | 'ADMIN_LEADER_ASSIGNED'
  | 'SUCCESSION_APPROVED';

export type AdminSuccessionUserRef = { id: number; name: string };

export type AdminSuccessionSummary = {
  id: number;
  clubId: number;
  clubName: string;
  requester: AdminSuccessionUserRef;
  status: SuccessionStatus;
  createdAt: string;
};

export type AdminSuccessionDetail = {
  id: number;
  club: { id: number; name: string };
  requester: AdminSuccessionUserRef | null;
  currentLeader: AdminSuccessionUserRef | null;
  reason: string;
  status: SuccessionStatus;
  actionNote: string | null;
  handledBy: AdminSuccessionUserRef | null;
  handledAt: string | null;
  createdAt: string;
};

export type AdminSuccessionSearchParams = {
  status?: SuccessionStatus;
  clubId?: number;
  page?: number;
  size?: number;
  sort?: string;
};

export type ProcessSuccessionPayload = {
  status: Exclude<SuccessionStatus, 'PENDING'>;
  actionNote?: string;
};

export type SubmitSuccessionRequestPayload = {
  reason: string;
};

/** 현재 사용자가 이 동아리에서 한 가장 최근 회장 승계 요청 1건(요청자 본인에게만). 처리자·현 회장 정보는 내려오지 않는다. */
export type LatestLeaderSuccessionRequest = {
  requestId: number;
  status: SuccessionStatus;
  reason: string;
  actionNote: string | null;
  createdAt: IsoInstantString;
  handledAt: IsoInstantString | null;
};

export type AssignAdminLeaderPayload = {
  newLeaderUserId: number;
  reason: string;
};

export type AdminClubMemberHistoryRow = {
  id: number;
  eventType: ClubMemberEventType;
  target: { id: number; name: string };
  actor: { id: number; name: string };
  fromRole: ClubMemberRole | null;
  toRole: ClubMemberRole | null;
  reason: string | null;
  createdAt: string;
};

export type AdminClubMemberHistoryParams = {
  page?: number;
  size?: number;
  sort?: string;
};

// ─── 홍보 요청 ──────────────────────────────────────────────────────────────

export type PromotionRequestStatus = 'PENDING' | 'ACCEPTED' | 'REJECTED';

export type AdminPromotionRequestUserRef = { id: number; name: string };

export type AdminPromotionRequestSummary = {
  id: number;
  club: { id: number; name: string };
  requester: AdminPromotionRequestUserRef;
  title: string;
  status: PromotionRequestStatus;
  createdAt: string;
};

export type AdminPromotionRequestDetail = {
  id: number;
  club: { id: number; name: string };
  requester: AdminPromotionRequestUserRef;
  title: string;
  description: string;
  suggestedBannerImageUrl: string | null;
  suggestedLinkUrl: string | null;
  status: PromotionRequestStatus;
  actionNote: string | null;
  handledBy: AdminPromotionRequestUserRef | null;
  handledAt: string | null;
  createdAt: string;
};

export type AdminPromotionRequestSearchParams = {
  status?: PromotionRequestStatus;
  clubId?: number;
  page?: number;
  size?: number;
  sort?: string;
};

export type ProcessPromotionRequestPayload = {
  status: Exclude<PromotionRequestStatus, 'PENDING'>;
  actionNote?: string;
};

export type SubmitPromotionRequestPayload = {
  title: string;
  description: string;
  suggestedBannerImageUrl?: string;
  suggestedLinkUrl?: string;
};

/** 운영진이 보는 이 동아리의 최근 홍보 요청 1건. 처리자 정보는 내려오지 않는다. */
export type LatestPromotionRequest = {
  requestId: number;
  status: PromotionRequestStatus;
  title: string;
  actionNote: string | null;
  createdAt: IsoInstantString;
  handledAt: IsoInstantString | null;
};

// ─── 홍보 배너 ──────────────────────────────────────────────────────────────

export type AdminPromotionBannerUserRef = { id: number; name: string };

/**
 * 랜딩 hero 배너의 색 톤 프리셋. 실제 bg/fg/accent hex 매핑은
 * frontend/apps/web/app/_lib/promotionPalette.ts 에 위치.
 */
export type PromotionPalette = 'INK' | 'PLAIN' | 'SAGE' | 'WARM' | 'CORAL' | 'BERRY' | 'SKY';

/** 프로모션 배너 렌더 모드. SYSTEM_COMPOSED=시스템 조합형, FULL_BLEED_IMAGE=완성 이미지형. */
export type PromotionRenderMode = 'SYSTEM_COMPOSED' | 'FULL_BLEED_IMAGE';

/** 백엔드 derived. NONE=클릭 불가, URL=직접 URL, NOTICE=공지 연결, CLUB=동아리 연결. */
export type PromotionLinkType = 'NONE' | 'URL' | 'NOTICE' | 'CLUB';

/** 어드민 응답 — 운영자가 비공개/삭제 공지도 식별 가능해야 하므로 title 그대로. */
export type AdminPromotionNoticeRef = {
  id: number;
  title: string;
  visibility: 'PUBLIC' | 'OFFICERS_ALL' | 'CLUB_SCOPED' | null;
  isAccessible: boolean;
};

/** 공개 응답 — isAccessible=false 면 title 이 빈 문자열로 옴 (백엔드 누출 방지). */
export type PublicPromotionNoticeRef = {
  id: number;
  title: string;
  isAccessible: boolean;
};

export type AdminPromotionSummary = {
  id: number;
  club: { id: number; name: string } | null;
  title: string;
  bannerImageUrl: string | null;
  linkUrl: string | null;
  active: boolean;
  displayOrder: number;
  createdBy: AdminPromotionBannerUserRef;
  createdAt: string;
  updatedAt: string;
  tag: string | null;
  subtitle: string | null;
  ctaLabel: string | null;
  emoji: string | null;
  palette: PromotionPalette;
  /** ISO 8601 — 노출 시작 시각. null=상시(즉시 노출). */
  startAt: string | null;
  /** ISO 8601 — 노출 종료 시각. null=상시(만료 없음). */
  endAt: string | null;
  renderMode: PromotionRenderMode;
  imageAltText: string | null;
  notice: AdminPromotionNoticeRef | null;
  linkType: PromotionLinkType;
};

export type AdminPromotionSearchParams = {
  active?: boolean;
  clubId?: number;
  page?: number;
  size?: number;
  sort?: string;
};

export type CreatePromotionPayload = {
  clubId?: number | null;
  title: string;
  bannerImageUrl?: string | null;
  linkUrl?: string | null;
  active: boolean;
  displayOrder: number;
  palette: PromotionPalette;
  tag?: string | null;
  subtitle?: string | null;
  ctaLabel?: string | null;
  emoji?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  renderMode?: PromotionRenderMode | null;
  imageAltText?: string | null;
  noticeId?: number | null;
};

export type UpdatePromotionPayload = {
  title?: string;
  bannerImageUrl?: string;
  linkUrl?: string | null;
  clubId?: number | null;
  active?: boolean;
  displayOrder?: number;
  clearClubId?: boolean;
  palette?: PromotionPalette;
  tag?: string;
  subtitle?: string;
  ctaLabel?: string;
  emoji?: string;
  startAt?: string;
  endAt?: string;
  renderMode?: PromotionRenderMode;
  imageAltText?: string;
  clearBannerImageUrl?: boolean;
  clearLinkUrl?: boolean;
  clearTag?: boolean;
  clearSubtitle?: boolean;
  clearCtaLabel?: boolean;
  clearEmoji?: boolean;
  clearStartAt?: boolean;
  clearEndAt?: boolean;
  clearImageAltText?: boolean;
  noticeId?: number;
  clearNoticeId?: boolean;
};

/** 비로그인 사용자도 볼 수 있는 공개 배너 카드 응답 (GET /promotions). */
export type PromotionCard = {
  id: number;
  club: { id: number; name: string } | null;
  title: string;
  bannerImageUrl: string | null;
  linkUrl: string | null;
  displayOrder: number;
  createdAt: string;
  tag: string | null;
  subtitle: string | null;
  ctaLabel: string | null;
  emoji: string | null;
  palette: PromotionPalette;
  renderMode: PromotionRenderMode;
  imageAltText: string | null;
  notice: PublicPromotionNoticeRef | null;
};

/**
 * GET /admin/pending-counts 응답. 관리자 콘솔 사이드바 뱃지용 도메인별 미처리 건수.
 *
 * "무엇이 미처리인가" 는 서버가 정한다 — 예를 들어 inquiryUnanswered 는 접수(RECEIVED)뿐 아니라
 * 관리자가 답변을 쓰기 시작한 상태(IN_PROGRESS)까지 포함한 합산값이다. 화면은 숫자만 그린다.
 */
export type AdminPendingCounts = {
  clubApproval: number;
  facilityBooking: number;
  inquiryUnanswered: number;
  promotionRequest: number;
  reportUnresolved: number;
  leaderSuccession: number;
  /** 제출 후 7일 넘게 처리되지 않은 지원서가 있는 진행 중 모집 수 — 운영진 미처리 리마인더 대상과 같은 집합. */
  stalePendingRecruitment: number;
  /**
   * 남은 미결(결과 미정 지원서·대기 가입 신청)이 있는 운영 중단 동아리 수 — totalPendingCount 에 포함된다.
   * 필드가 없으면 옛 백엔드 — 총동연 홈은 이 칸을 그리지 않는다.
   */
  inactiveClubPending?: number;
  totalPendingCount: number;
};

/** 처리 대기 추이의 하루 — 그날 하루 끝(다음 날 00:01 KST) 남은 대기 건수 합계. 기록이 없는 날은 null(0 과 다르다). */
export type AdminPendingTrendDay = {
  /** KST 날짜 "YYYY-MM-DD" */
  date: string;
  totalPendingCount: number | null;
};

/**
 * GET /admin/pending-trend 응답 — 총동연 홈 처리 대기 추이.
 * days 는 지난 13일(오래된 날부터, 마지막이 KST 어제). 오늘 값은 이 응답에 없다 — 머리말과 같은 pending-counts 의
 * totalPendingCount 를 쓴다. recentFlow 는 최근 7일(롤링) 접수·처리로 신고·문의·시설 예약·홍보·회장 승계만 센다.
 */
export type AdminPendingTrend = {
  days: AdminPendingTrendDay[];
  recentFlow: { days: number; receivedCount: number; handledCount: number };
};

/** 주간 브리핑 한 업무의 그 주 접수·처리 건수. */
export type AdminWeeklyFlow = { receivedCount: number; handledCount: number };

/**
 * GET /admin/weekly-briefing?weekStart= 응답 — 고른 주(KST 월 00:00 ~ 다음 월 00:00)의 접수·처리·남은 대기·활동.
 * endPending 은 그 주 일요일 하루 끝 기록(홈 처리 대기 추이의 같은 날 막대)이고, 기록이 없으면 null 이다(0 과 다르다).
 * 이 API 는 운영 중단 미결 칸을 늘 주므로 Required 다. weekStart 가 범위 밖이면 400(code WEEK_*).
 */
export type AdminWeeklyBriefing = {
  flow: {
    report: AdminWeeklyFlow;
    inquiry: AdminWeeklyFlow;
    facilityBooking: AdminWeeklyFlow;
    promotionRequest: AdminWeeklyFlow;
    leaderSuccession: AdminWeeklyFlow;
  };
  endPending: Required<AdminPendingCounts> | null;
  /** 남은 대기 기록이 처음 시작된 날(KST "YYYY-MM-DD"). 기록이 하나도 없으면 null. */
  pendingRecordStartedOn: string | null;
  /** 그 주에 나간 답변 수와 접수부터 답변까지 평균(분). 답변이 없으면 averageMinutes 는 null. */
  inquiryFirstAnswer: { answerCount: number; averageMinutes: number | null };
  federationNoticeCount: number;
  recruitment: { createdCount: number; endedCount: number; applicationCount: number };
  fee: { billCount: number; billedClubCount: number; paymentCount: number; voidedPaymentCount: number; accountChangedClubCount: number };
  profileCheckConfirmedCount: number;
};

/** 주간 브리핑 히트맵 시설 한 줄 — occupiedSlotCounts 는 월~일 7칸, 그날 예약이 걸친 1시간 칸 수(09~22시, 0~13). */
export type AdminWeeklyFacilityHeatmapRow = {
  facilityId: number;
  roomName: string;
  sortOrder: number;
  occupiedSlotCounts: number[];
};

/**
 * GET /admin/weekly-briefing/facility-heatmap?weekStart= 응답 — 예약 캘린더의 차단 칸과 같은 판정. 보관하지 않은 시설, sort_order 순.
 * 끝난 주와 진행 중인 이번 주를 받는다. currentMonthCrawledAt 은 이번 달 학교 일정 수집 시각(없으면 null).
 */
export type AdminWeeklyFacilityHeatmap = {
  facilities: AdminWeeklyFacilityHeatmapRow[];
  currentMonthCrawledAt: IsoInstantString | null;
};

/** 이번 주 모집 기간이 끝나는 진행 중 모집 한 줄 — 외부 폼은 두잉 지원이 없어 undecidedApplicationCount 가 null. */
export type AdminClosingRecruitment = {
  recruitmentId: number;
  title: string;
  clubId: number;
  clubName: string;
  /** KST 날짜 "YYYY-MM-DD" */
  endDate: string;
  /** 저장 상태 — 이 목록은 늘 'OPEN'. */
  status: RecruitmentStatus;
  /** 서버가 오늘(KST) 기준으로 정한 표시 상태 — OPEN 인데 CLOSED 면 기간이 지났지만 아직 마감 전(isRecruitmentExpiredOpen). */
  displayStatus: RecruitmentDisplayStatus;
  applicationMode: ApplicationMode;
  undecidedApplicationCount: number | null;
};

/** GET /admin/weekly-briefing/closing-recruitments 응답 — weekStart 는 서버가 정한 이번 주 월요일(둘째 구역의 기준). */
export type AdminClosingRecruitments = {
  weekStart: string;
  recruitments: AdminClosingRecruitment[];
};

/** 총동연 홈 자동 작업 키 — 서버 MonitoredJob 선언 순서와 같다. */
export type AdminJobKey =
  | 'RECRUITMENT_AUTO_CLOSE'
  | 'APPLICATION_PENDING_REMINDER'
  | 'FACILITY_RESERVATION_CRAWL'
  | 'FACILITY_BOOKING_MATCHING'
  | 'FEDERATION_INQUIRY_PURGE'
  | 'CLUB_REGISTRATION_PURGE';

/** 자동 작업 한 줄의 화면 상태 — 판정은 서버가 한다. NOT_YET = 첫 실행 전, OVERDUE = 늦음, DISABLED = 꺼짐. */
export type AdminJobHealth = 'OK' | 'PARTIAL' | 'FAILED' | 'OVERDUE' | 'NOT_YET' | 'DISABLED';

/**
 * GET /admin/job-statuses 의 한 줄. job·health 는 앞선 백엔드가 모르는 값을 보낼 수 있어 string 이다 —
 * 화면은 아는 키만 그리고(AdminJobKey), 모르는 상태는 경고로 세지 않는다(fail-open).
 * 시각은 ISO Instant(…Z). 기록이 없으면 job·health 를 뺀 값이 null 이다.
 */
export type AdminJobStatus = {
  job: string;
  health: string;
  lastFinishedAt: string | null;
  lastSucceededAt: string | null;
  /** SUCCESS·PARTIAL·FAILED */
  lastOutcome: string | null;
  resultCount: number | null;
  failedCount: number | null;
};

/** GET /admin/job-statuses 응답 — 작업 6개, 서버 순서. */
export type AdminJobStatuses = {
  jobs: AdminJobStatus[];
};

/**
 * GET /admin/club-signals 응답 — 총동연 홈 동아리 현황. 각 수는 목록 ?status=ACTIVE&signal=… 의 totalElements 와 같은 식이다(같은 순간 기준).
 * oldest* 는 그 묶음의 clubCount 가 0 일 때만, 그리고 그때 반드시 null 이다. 묶음 사이는 별도 문장이라 스냅숏이 다를 수 있다 —
 * 화면은 묶음 사이 불변식을 가정하지 않는다(뺄셈은 0 아래로 자른다). 404 면 이 API 를 모르는 옛 백엔드다.
 */
export type AdminClubSignals = {
  activeClubCount: number;
  resultWaiting: {
    clubCount: number;
    /** 신호 모집들의 결과 미확정 지원 합(지원서 단위) */
    applicationCount: number;
    /** 신호 모집 중 가장 이른 끝난 날 — KST 날짜 'YYYY-MM-DD' */
    oldestEndedOn: string | null;
  };
  joinRequestWaiting: {
    clubCount: number;
    /** 신호 동아리의 대기 신청 전부(7일 안 신청 포함) */
    requestCount: number;
    oldestRequestedAt: IsoInstantString | null;
  };
  noRecordClubCount: number;
  operatorInactiveClubCount: number;
};

/**
 * GET /admin/profile-check 응답 — 학기별 사용자 정보 확인 팝업의 설정과 확인 현황(총동연).
 *
 * 학기는 서버가 날짜로 정한다(서울 기준 3~8월 = 그해 1학기, 9~2월 = 그해 2학기). 점검 학기 = 오늘 + 14일이 속한 학기라
 * 학기 시작 2주 전(1학기 2/15 — 윤년은 2/16, 2학기 8/18)부터 새 학기다. semester* 는 통계 기준 학기(켤 때 기록된 학기,
 * 기록이 없으면 점검 학기)이고 currentSemester* 는 점검 학기다. 둘이 다르면 지난 학기에 켜 둔 팝업이 점검 학기가 넘어가
 * 멈춘 상태다 — enabled 는 실제 노출 여부라 이때 false 다. 설정 행이 없으면 서버가 기본 문구·OFF 로 채운다.
 */
export type AdminProfileCheck = {
  enabled: boolean;
  semesterYear: number;
  semesterTerm: 1 | 2;
  currentSemesterYear: number;
  currentSemesterTerm: 1 | 2;
  title: string;
  message: string;
  /** 대상 = 정지·탈퇴·졸업생이 아닌 회원(총동연 계정 포함). 확인 완료·미확인은 같은 대상 안에서 센다. */
  targetCount: number;
  confirmedCount: number;
  unconfirmedCount: number;
};

/** PUT /admin/profile-check 바디(204). 켜면 서버가 점검 학기를 대상으로 기록한다. */
export type UpdateAdminProfileCheckPayload = {
  title: string;
  message: string;
  enabled: boolean;
  /** 화면이 GET 에서 받은 점검 학기 — 서버가 켜는 저장에서 지금의 점검 학기와 대조해 다르면 409(PROFILE_CHECK_SEMESTER_CHANGED). */
  currentSemesterYear: number;
  currentSemesterTerm: number;
};
