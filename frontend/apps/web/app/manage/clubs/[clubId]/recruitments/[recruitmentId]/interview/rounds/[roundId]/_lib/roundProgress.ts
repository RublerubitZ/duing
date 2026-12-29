import { daysUntilKst, kstDateTimeFormatter, parseKstInstant } from '@duing/hooks';
import type { InterviewRoundDetail, InterviewRoundDetailMember } from '@duing/types';

import { isDecidedApplicationResult } from '../_components/memberStatusLabels';

/** 라운드에 남아 있는 사람 — 제외된 사람만 뺀다. */
export function activeMembers(detail: InterviewRoundDetail): InterviewRoundDetailMember[] {
  return detail.members.filter((member) => member.status !== 'EXCLUDED');
}

/** 자리를 가진 사람 — 서버의 확정 대상과 같다(결과가 정해졌어도 자리가 있으면 든다). counts.assignedCount 는 확정한 뒤에야 오른다. */
export function assignedMembers(detail: InterviewRoundDetail): InterviewRoundDetailMember[] {
  return activeMembers(detail).filter((member) => member.assignedSlotId !== null);
}

/** 라운드를 취소하면 알림을 받을 사람 수 — 초안은 아무도 요청을 받지 않았고, 결과가 정해진 사람은 서버가 거른다. */
export function cancelNoticeCount(detail: InterviewRoundDetail): number {
  if (detail.status === 'DRAFT') return 0;
  return activeMembers(detail).filter((member) => !isDecidedApplicationResult(member.applicationResult)).length;
}

const DEADLINE_FORMATTER = kstDateTimeFormatter({
  month: 'numeric',
  day: 'numeric',
  weekday: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

/** 응답 마감을 글로 — 기기 시계로 잰 값이라 글에만 쓴다. 마감이 지났는지에 따른 분기는 서버의 detail.deadlinePassed 로 한다. */
export function deadlineText(
  deadline: string,
  now: Date,
): { state: 'upcoming' | 'today' | 'passed'; daysLeft: number; dateTime: string } {
  const deadlineInstant = parseKstInstant(deadline);
  const daysLeft = daysUntilKst(deadline, now);
  const { month, day, weekday, hour, minute } = Object.fromEntries(
    DEADLINE_FORMATTER.formatToParts(deadlineInstant).map((part) => [part.type, part.value]),
  );
  return {
    state: now > deadlineInstant ? 'passed' : daysLeft === 0 ? 'today' : 'upcoming',
    daysLeft,
    dateTime: `${month}월 ${day}일 (${weekday}) ${hour}:${minute}`,
  };
}
