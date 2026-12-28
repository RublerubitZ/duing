import type { AdminPublicEventStatus } from '@duing/types';

export type ModerationAction = 'view' | 'edit' | 'hide' | 'restore' | 'delete';

export const PUBLIC_EVENT_STATUS_LABEL: Record<AdminPublicEventStatus, string> = {
  PUBLIC: '공개 중',
  ENDED: '종료',
  HIDDEN: '내림',
  CLUB_INACTIVE: '동아리 운영 중단',
};

export const PUBLIC_EVENT_STATUS_BADGE_CLASS: Record<AdminPublicEventStatus, string> = {
  PUBLIC: 'bg-sage/10 text-sage-deep',
  ENDED: 'bg-graysoft text-charcoal-2',
  HIDDEN: 'bg-coral/10 text-coral-deep',
  CLUB_INACTIVE: 'bg-warm/10 text-warm-deep',
};

/** 적은 사유가 누구에게 어떻게 가는지. */
export function reasonHintFor(action: 'edit' | 'hide' | 'delete', clubActive: boolean): string {
  if (!clubActive) return '운영 중단된 동아리라 알림이 가지 않아요. 기록에는 남아요.';
  // shortcut: 지운 행사는 작성 창이 없어 알림이 유일한 길인데 아직 알림이 없다 — E3(2/11)에서 이 줄을 지우고 아래 문구로 합친다.
  if (action === 'delete') return '아직 알림이 가지 않아요. 동아리에 직접 알려 주세요.';
  return '동아리 운영진에게 그대로 보여요.';
}
