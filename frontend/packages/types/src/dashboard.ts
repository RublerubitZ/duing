// 운영자 대시보드 v1 뷰모델 — 백엔드 DTO가 아니라 FE에서 조합한 파생 타입.
// 라우팅 경로(href)는 담지 않는다(식별자만). 링크는 web 레이어에서 toRoute로 생성.
import type { BookingStatus } from './facility';
import type { InterviewRoundStatus } from './interviewRound';

export type ActionItemType =
  | 'APPLICANTS_AWAITING_REVIEW'
  | 'INTERVIEW_ROUND_NEEDED'
  | 'INTERVIEW_ROUND_UNCONFIRMED'
  | 'INTERVIEW_RESPONSE_UNCOLLECTED'
  | 'INTERVIEW_RESULT_PENDING'
  | 'CLOSED_RECRUITMENT_UNDECIDED';

export type ActionItem = {
  type: ActionItemType;
  recruitmentId: number;
  recruitmentTitle: string;
  roundId?: number;
  roundTitle?: string;
  /** 라운드 상태 — INTERVIEW_ROUND_UNCONFIRMED 에만. 같은 줄 이름 아래 묶음·버튼·이동을 상태별로 나누는 데 쓴다. */
  roundStatus?: InterviewRoundStatus;
  /** 남은 면접 대상이 없는 초안 — INTERVIEW_ROUND_UNCONFIRMED·DRAFT 에만(아니면 키가 없다). 이어 쓸 수 없어 정리(폐기)로 안내한다. */
  draftWithoutMembers?: true;
  /** 검토 대기 인원, 미응답 인원 등 맥락 수치 */
  count?: number;
  /** 마감/기한까지 남은 일수. 음수면 경과 */
  daysLeft?: number;
  /** 가장 오래된 미처리 지원서부터 지난 KST 날짜 수 — APPLICANTS_AWAITING_REVIEW 에만, 미처리가 있을 때만 */
  pendingDays?: number;
  /** 지원 완료·보류 인원 — APPLICANTS_AWAITING_REVIEW 에만, 통계가 있을 때만. 모집 상세 할 일 줄의 둘째 줄이 쓴다. */
  submitted?: number;
  onHold?: number;
};

export type TodayScheduleKind = 'INTERVIEW' | 'EVENT';

export type TodayScheduleItem = {
  kind: TodayScheduleKind;
  title: string;
  /** ISO datetime */
  startAt: string;
  endAt: string | null;
  location: string | null;
  /** INTERVIEW 딥링크용 */
  recruitmentId?: number;
  roundId?: number;
  /** INTERVIEW 슬롯 식별자 — 키 충돌 방지용 */
  slotId?: number;
  /** EVENT 식별자(v1 비링크) */
  eventId?: number;
};

export type ApplicantStatusTotals = {
  total: number;
  submitted: number;
  onHold: number;
  interviewPending: number;
  accepted: number;
  rejected: number;
  capacity: number;
};

// 운영 업무(모집 외) — 홈 업무 큐의 가입 요청·회비 연체·은행 입금 검토·명단 점검·시설 예약 결과. ActionItem 처럼 식별자·수치만 담고 href 는 web 이 만든다.
export type OperationItemType =
  | 'JOIN_REQUESTS_PENDING'
  | 'FEE_OVERDUE'
  | 'BANK_REVIEW_PENDING'
  | 'ROSTER_CHECK'
  | 'FACILITY_BOOKING_ATTENTION';

export type FacilityAttentionStatus = Extract<BookingStatus, 'REJECTED' | 'CONFLICT'>;

export type OperationItem =
  | { type: 'JOIN_REQUESTS_PENDING'; count: number; /** 가장 이른 대기 요청의 절대시각 */ oldestRequestedAt: string }
  | { type: 'FEE_OVERDUE'; /** 연체 청구 건수(인원 아님) */ count: number }
  | { type: 'BANK_REVIEW_PENDING'; count: number }
  | { type: 'ROSTER_CHECK'; semesterYear: number; semesterTerm: number; /** 점검 마지막 날 yyyy-MM-dd */ endsOn: string }
  | {
      type: 'FACILITY_BOOKING_ATTENTION';
      bookingId: number;
      roomName: string;
      /** yyyy-MM-dd */
      date: string;
      /** HH:mm:ss — 표시는 web bookingTimeLabel 경유 */
      startTime: string;
      endTime: string;
      status: FacilityAttentionStatus;
    };

export type DashboardTask =
  | { source: 'RECRUITMENT'; item: ActionItem }
  | { source: 'OPERATION'; item: OperationItem };

export type DashboardTaskGroupKey = 'NOW' | 'WAITING' | 'INFO';

export type DashboardTaskGroup = { key: DashboardTaskGroupKey; tasks: DashboardTask[] };
