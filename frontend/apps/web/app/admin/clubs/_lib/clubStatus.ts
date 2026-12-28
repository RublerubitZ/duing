import type { AdminClubSearchParams, AdminClubSummary, ClubStatus } from '@duing/types';
import { APPLICATION_CLOSED_WITHOUT_RESULT_LABEL } from '@/app/_constants/application-status';

export const STATUS_LABEL: Record<ClubStatus, string> = {
  PENDING_APPROVAL: '승인 대기',
  ACTIVE: '운영 중',
  INACTIVE: '운영 중단',
  REJECTED: '거절',
};

export const STATUS_BADGE_CLASS: Record<ClubStatus, string> = {
  PENDING_APPROVAL: 'bg-warm/10 text-warm-deep',
  ACTIVE: 'bg-sage/10 text-sage-deep',
  INACTIVE: 'bg-line text-charcoal',
  REJECTED: 'bg-coral/10 text-coral-deep',
};

/** 운영 중단 동아리의 결과 미정 지원서·대기 가입 신청을 한 번에 끝내는 동작 이름 — 표 버튼과 상태 변경 안내가 같이 쓴다. */
export const PENDING_CLEANUP_ACTION_LABEL = '남은 미결 정리';

/** 'INACTIVE_PENDING' 은 상태가 아니라 "운영 중단 + 남은 미결 있음" 조회 조건이다(총동연 홈 '운영 중단 미결' 칸의 도착 탭). */
export type StatusFilter = 'ALL' | ClubStatus | 'INACTIVE_PENDING';

export const STATUS_FILTER_ORDER: ReadonlyArray<StatusFilter> = [
  'ALL',
  'PENDING_APPROVAL',
  'ACTIVE',
  'INACTIVE',
  'REJECTED',
  'INACTIVE_PENDING',
];

export const STATUS_FILTER_LABEL: Record<StatusFilter, string> = {
  ALL: '전체',
  PENDING_APPROVAL: '승인 대기',
  ACTIVE: '운영 중',
  INACTIVE: '운영 중단',
  REJECTED: '거절',
  INACTIVE_PENDING: '미결 정리 필요',
};

/** 탭 → 목록 조회 조건. 서버 status 는 ClubStatus 만 받는다 — 'INACTIVE_PENDING' 을 그대로 보내면 400 이다. */
export const statusFilterParams = (
  filter: StatusFilter,
): Pick<AdminClubSearchParams, 'status' | 'needsPendingCleanup'> => {
  if (filter === 'ALL') return {};
  if (filter === 'INACTIVE_PENDING') return { status: 'INACTIVE', needsPendingCleanup: true };
  return { status: filter };
};

/**
 * 각 상태에서 의미적으로 자연스러운 전이 액션. 백엔드는 임의 전이를 허용하지만
 * ADMIN 콘솔 UI 가 노출하는 액션을 도메인 흐름에 맞춰 제한해 사용자 혼선을 줄인다.
 */
export type StatusAction = {
  label: string;
  nextStatus: ClubStatus;
  /** AlertDialog 의 confirm 버튼 색조 — 'primary' (긍정) / 'danger' (부정/되돌릴 수 없는 느낌) */
  tone: 'primary' | 'danger';
  /** dialog 본문에 들어갈 설명 */
  description: string;
  /** 누르면 무엇이 달라지는지 한 줄 — 모바일 관리 시트가 이름 아래에 적는다. */
  result: string;
};

export const STATUS_ACTIONS: Record<ClubStatus, ReadonlyArray<StatusAction>> = {
  PENDING_APPROVAL: [
    {
      label: '승인',
      nextStatus: 'ACTIVE',
      tone: 'primary',
      description: '승인하면 학생 탐색 페이지에 즉시 노출됩니다.',
      result: '학생 탐색 화면에 바로 보입니다',
    },
    {
      label: '거절',
      nextStatus: 'REJECTED',
      tone: 'danger',
      description: '거절 상태로 변경합니다. 동아리장은 정보를 보완해 재심사를 요청할 수 있습니다.',
      result: '사유를 적어 거절합니다',
    },
  ],
  ACTIVE: [
    {
      label: '운영 중단',
      nextStatus: 'INACTIVE',
      tone: 'danger',
      description: `학생 탐색 페이지에서 동아리가 즉시 숨겨지고, 진행 중인 모집은 모두 마감됩니다. 마감은 되돌릴 수 없습니다. 기존 멤버십·지원 이력은 그대로 유지됩니다. 결과가 정해지지 않은 지원은 학생에게 '${APPLICATION_CLOSED_WITHOUT_RESULT_LABEL}'로 남고, 재활성하면 운영진이 결과를 확정할 수 있습니다. 운영 중단 상태에서 '${PENDING_CLEANUP_ACTION_LABEL}'로 정리할 수도 있습니다.`,
      result: '탐색에서 숨기고 진행 중인 모집을 모두 마감합니다',
    },
  ],
  INACTIVE: [
    {
      label: '재활성',
      nextStatus: 'ACTIVE',
      tone: 'primary',
      description: `운영 중단을 해제하고 학생 탐색 페이지에 다시 노출시킵니다. 중단 시 마감된 모집은 복구되지 않으므로 새로 등록해야 합니다. 결과가 정해지지 않은 지원은 운영진이 이어서 확정할 수 있습니다. 재활성하지 않고 '${PENDING_CLEANUP_ACTION_LABEL}'로 정리할 수도 있습니다.`,
      result: '탐색 화면에 다시 보입니다',
    },
  ],
  REJECTED: [
    {
      label: '재심사 대기로 전환',
      nextStatus: 'PENDING_APPROVAL',
      tone: 'primary',
      description: '승인 대기 상태로 되돌립니다. 동아리장이 신청 내용을 보완한 뒤 사용합니다.',
      result: '승인 대기로 되돌립니다',
    },
  ],
};

/**
 * 화면에 드러낼 학생 등록 신청 — 심사 중·반려일 때만. 승인 뒤에는 일반 동아리와 같다(등록 신청 스펙 §8-3).
 * registration 키가 없는 옛 백엔드·총동연이 직접 만든 동아리(null)는 null 이다.
 */
export const shownRegistration = (club: AdminClubSummary) =>
  club.registration && (club.status === 'PENDING_APPROVAL' || club.status === 'REJECTED') ? club.registration : null;

/** 심사 중 학생 신청은 상세에서 신청 자료를 본 뒤에만 승인·거절한다 — 목록 어디에도 바로 승인하는 길을 두지 않는다. */
export const needsRegistrationReview = (club: AdminClubSummary): boolean =>
  shownRegistration(club) !== null && club.status === 'PENDING_APPROVAL';

export const isDeletableClub = (club: AdminClubSummary): boolean =>
  club.status === 'INACTIVE' || club.status === 'REJECTED';
