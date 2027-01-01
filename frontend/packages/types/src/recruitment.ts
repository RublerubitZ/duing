import type { ApplicationStatus } from './application';

export type RecruitmentStatus = 'OPEN' | 'CLOSED';
export type ApplicationMode = 'SELF' | 'EXTERNAL';
export type TargetRole = 'MEMBER' | 'OFFICER';
export type RecruitmentDisplayStatus = 'UPCOMING' | 'OPEN' | 'ALWAYS_OPEN' | 'CLOSED';

export type RecruitmentSummary = {
  id: number;
  clubId: number;
  clubName: string;
  title: string;
  startDate: string; // ISO yyyy-MM-dd
  endDate: string | null; // null = 상시모집
  capacity: number;
  status: RecruitmentStatus;
  displayStatus: RecruitmentDisplayStatus;
  effectivelyOpen: boolean;
  applicationMode: ApplicationMode;
  externalFormUrl: string | null;
  useInterview: boolean;
  targetRole: TargetRole;
  // 마감이 실제로 일어난 시각 (Instant ISO-8601 `…Z`). 마감 전이거나 종료 시각이 없는 레거시 마감 건은 null.
  // KST 날짜부가 필요하면 반드시 KST 변환 경유 — slice(0, 10) 은 UTC 날짜라 자정 부근 하루 어긋난다.
  closedAt: string | null;
};

/**
 * 기간이 끝났는데 OPEN 인 모집의 자동 마감 전망(#1572·#1583) — 서버가 자동 마감 잡과 같은 계산으로 낸다.
 * 유예가 끝났는지는 서버의 오늘로 판정한 gracePeriodOver 를 그대로 쓴다(화면은 날짜를 비교하지 않는다, #896).
 * 값이 null·undefined 면 옛 서버이거나, 기간이 끝난 OPEN 모집이 아니거나, 자동 마감이 꺼져 있다 — 화면은 옛 동작으로 돌아간다.
 */
export type RecruitmentAutoCloseOutlook = {
  /** 막는 것이 없을 때 자동 마감되는 첫날(KST 'YYYY-MM-DD') — 이날 새벽 0시 40분 실행이 닫는다. */
  closesOn: string;
  gracePeriodOver: boolean;
  /** 자동 마감을 막는 결과 없는 지원 수(지원 완료·보류·면접 대기, 탈퇴한 지원자 제외). */
  undecidedApplicationCount: number;
  /** 자동 마감을 막는 진행 중 면접 라운드 수(초안·응답 수집·배정 중) — 결과를 기다리는 사람이 남은 라운드만 센다. */
  inProgressRoundCount: number;
};

/**
 * 모집 마감 경로(#1583) — 서버 RecruitmentClosedVia 와 같은 값. 경로가 기록되기 전(V141 이전) 마감은 값이 없다.
 * 화면은 모르는 값이 와도 지어내지 않고 표기를 생략한다.
 */
export type RecruitmentClosedVia =
  | 'MANAGER'
  | 'ADMIN_FORCE'
  | 'AUTO'
  | 'NEW_RECRUITMENT'
  | 'CLUB_DEACTIVATION'
  | 'CLUB_CLOSURE';

/** GET /leader/clubs/{clubId}/recruitments/closed-via 의 항목 — 경로가 기록된 모집만 온다. 마감한 사람은 없다. */
export type RecruitmentClosedViaItem = { recruitmentId: number; closedVia: RecruitmentClosedVia };

export type QuestionType = 'TEXT' | 'SINGLE_CHOICE' | 'MULTIPLE_CHOICE';

export type RecruitmentQuestionChoice = {
  id: string;
  label: string;
};

export type RecruitmentQuestionItem = {
  id: string;
  text: string;
  type: QuestionType;
  required: boolean;
  choices: RecruitmentQuestionChoice[];
};

/** 생성·수정 페이로드용 — id 는 수정 시 왕복(신규 항목은 null), 서버가 발급·보존한다. */
export type QuestionChoicePayload = {
  id?: string | null;
  label: string;
};

export type QuestionItemPayload = {
  id?: string | null;
  text: string;
  type: QuestionType;
  required: boolean;
  choices: QuestionChoicePayload[];
};

export type RecruitmentDetail = RecruitmentSummary & {
  content: string | null;
  questions: string[];
  // TODO(legacy-questions-v1): 구 BE 소멸 후 required 로 승격
  questionItems?: RecruitmentQuestionItem[];
  interviewStartDate: string | null;
  interviewEndDate: string | null;
  showApplicantCount: boolean;
  applicantCount: number | null;
  // 면접 가능시간 제출 마감 (LocalDateTime) — useInterview=true 면집 모집에서만 의미가 있다.
  // 백엔드는 모집 endDate 기반으로 산출하며 클라이언트는 deadline 경과 시 picker 를 disable 한다.
  interviewAvailabilityDeadline?: string | null;
};

/**
 * 학생 공개 화면(동아리 상세 페이지) 전용 모집 읽기 모델.
 * ClubDetail.activeRecruitment 에 임베드된다. 운영자용 RecruitmentDetail 과 별개.
 */
export type StudentRecruitmentProjection = {
  id: number;
  title: string;
  startDate: string;
  endDate: string | null;
  displayStatus: RecruitmentDisplayStatus;
  capacity: number;
  useInterview: boolean;
  targetRole: TargetRole;
  applicationMode: ApplicationMode;
  externalFormUrl: string | null;
  interviewStartDate: string | null;
  interviewEndDate: string | null;
  applicantCount: number | null;
};

/** AI 모집 초안 요청 — 저장되는 값이 없다. */
export type CreateRecruitmentAiDraftPayload = {
  targetRole: TargetRole;
  useInterview: boolean;
  memo?: string;
};

/** AI 모집 초안 — 질문은 모집 생성 요청과 같은 모양이다. */
export type RecruitmentAiDraft = {
  content: string;
  questionItems: QuestionItemPayload[];
};

export type CreateRecruitmentPayload = {
  title: string;
  content?: string;
  startDate: string;
  endDate?: string | null;
  capacity: number;
  // TODO(legacy-questions-v1): 신 FE 는 사용하지 않음 — 제거 예정. questionItems 와 동시 전송 시 백엔드 400.
  questions?: string[];
  questionItems?: QuestionItemPayload[];
  applicationMode?: ApplicationMode;
  externalFormUrl?: string;
  useInterview?: boolean;
  targetRole?: TargetRole;
  interviewStartDate?: string | null;
  interviewEndDate?: string | null;
  showApplicantCount?: boolean;
};

/**
 * 총동연 모집 콘솔 정렬. 서버가 정렬 규칙을 정하며 클라이언트는 키만 고른다.
 * STALE = 오래 방치된 순(진행 중 먼저, 가장 오래된 미처리 지원서 순).
 */
export type AdminRecruitmentSort = 'LATEST' | 'APPLICANTS' | 'DEADLINE' | 'STALE';

export type AdminRecruitmentSearchParams = {
  q?: string;
  status?: RecruitmentStatus;
  mode?: ApplicationMode;
  sort?: AdminRecruitmentSort;
};

export type AdminRecruitmentSummary = {
  recruitmentId: number;
  clubId: number;
  clubName: string;
  title: string;
  applicationMode: ApplicationMode;
  status: RecruitmentStatus;
  /**
   * 서버가 계산한 표시 상태. 강제 마감 가능 여부 같은 액션 판정은 status 를 보고, 화면 표기는 이 값을
   * 쓴다 — 총동연·학생·운영진이 같은 모집을 다르게 부르지 않게 하는 단일 근거다.
   */
  displayStatus: RecruitmentDisplayStatus;
  /** 외부 폼 모집은 두잉에 지원 데이터가 없어 0 이 아니라 null(해당 없음)이다. */
  applicantCount: number | null;
  startDate: string; // ISO yyyy-MM-dd
  endDate: string | null; // null = 상시모집
  /** 마감이 실제로 일어난 시각. 마감 전이거나 종료 시각이 없는 레거시 마감 건은 null. */
  closedAt: string | null;
  updatedAt: string;
};

/**
 * GET /admin/recruitments 목록 행. 상세 타입이 Summary 를 확장하므로 목록에만 오는 세 값은 여기에 둔다.
 * 미처리 = 처리되지 않은(SUBMITTED) 지원서 — 외부 폼 모집은 지원자 수처럼 둘 다 null(해당 없음)이다.
 */
export type AdminRecruitmentListItem = AdminRecruitmentSummary & {
  pendingApplicationCount: number | null;
  /** 가장 오래된 미처리 지원서의 제출 시각. 미처리가 없거나 외부 폼이면 null. */
  oldestPendingSubmittedAt: string | null;
  /** 회장·임원의 세션 사용·로그인 중 가장 늦은 시각. 운영진이 없거나 기록이 남지 않았으면 null. */
  operatorsLastActiveAt: string | null;
  /** 자동 마감 전망 — 목록에만 온다. 없으면(undefined·null) '운영 개입 필요'를 지금처럼 붙인다. */
  autoClose?: RecruitmentAutoCloseOutlook | null;
};

/** 외부 폼 모집의 가입 코드·요청 현황. 전부 서버 계산값이라 화면은 표시만 한다. */
export type AdminJoinLinkStatus = {
  linkStatus: 'ACTIVE' | 'EXPIRED' | 'EXHAUSTED';
  generation: number | null;
  maxUses: number;
  usedCount: number;
  totalRequestCount: number;
  pendingCount: number;
  enrolledCount: number;
  joinWindowDays: number;
  joinExpiresAt: string | null;
};

export type AdminRecruitmentDetail = AdminRecruitmentSummary & {
  externalFormUrl: string | null;
  /** 외부 폼 모집이라도 활성 코드가 없으면 null — 화면은 "코드 없음"으로 읽는다. */
  joinLink: AdminJoinLinkStatus | null;
  /** 마감 경로(#1583). 마감 전·V141 이전 마감은 null, 옛 서버는 undefined — 둘 다 '마감 경로' 줄을 띄우지 않는다. */
  closedVia?: RecruitmentClosedVia | null;
  /** 마감한 사람 이름. 사람이 없거나(자동 마감) 탈퇴했으면 null — 사람이 있는 경로면 '탈퇴한 회원'으로 읽는다. */
  closedByName?: string | null;
};

export type ForceCloseRecruitmentPayload = { reason?: string };

/** 총동연 지원자 목록 정렬 — 제출 시각 기준 최신순/오래된순 둘뿐이다. */
export type AdminApplicantSort = 'LATEST' | 'OLDEST';

export type AdminApplicantSearchParams = {
  q?: string;
  status?: ApplicationStatus;
  sort?: AdminApplicantSort;
};

/** 총동연 지원자 목록 행 — 감독에 필요한 신원 항목만 담고 학년·답변·평가는 없다. */
export type AdminApplicant = {
  applicationId: number;
  userName: string;
  studentId: string;
  college: string;
  major: string;
  status: ApplicationStatus;
  submittedAt: string;
};

export type AdminApplicantList = {
  /** 검색·필터와 무관한 모집 전체 지원자 수 — 표의 행 수와 다를 수 있다. */
  total: number;
  /** 건수가 0 인 상태는 키 자체가 없다 — 화면은 없는 키를 0 으로 읽는다. */
  statusCounts: Partial<Record<ApplicationStatus, number>>;
  applicants: AdminApplicant[];
};

/** 총동연 지원서 상세 — 읽기 전용이라 평가·면접·연락처는 응답에 없다. */
export type AdminApplicationDetail = {
  applicationId: number;
  recruitmentId: number;
  recruitmentTitle: string;
  clubId: number;
  clubName: string;
  applicant: { name: string; studentId: string; college: string; major: string };
  status: ApplicationStatus;
  submittedAt: string;
  /** 최초 제출 항목은 previousStatus 가 null. 처리자 이름은 동아리 내부 정보라 담기지 않는다. */
  statusHistory: {
    previousStatus: ApplicationStatus | null;
    newStatus: ApplicationStatus;
    changedAt: string;
  }[];
  /** 미답변 질문의 answer 는 빈 문자열이다. */
  answers: { question: string; answer: string }[];
};

export type UpdateRecruitmentPayload = {
  title?: string;
  content?: string | null;
  startDate?: string;
  endDate?: string;
  capacity?: number;
  useInterview?: boolean;
  // TODO(legacy-questions-v1): 신 FE 는 사용하지 않음 — 제거 예정. questionItems 와 동시 전송 시 백엔드 400.
  questions?: string[];
  questionItems?: QuestionItemPayload[];
  interviewStartDate?: string | null;
  interviewEndDate?: string | null;
  showApplicantCount?: boolean;
};
