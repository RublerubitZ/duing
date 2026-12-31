import { parseKstInstant } from '@duing/hooks';
import type { InterviewRoundDetail, InterviewRoundDetailMember, InterviewRoundDetailSlot } from '@duing/types';

import { assignedMembers, type ScheduleDay } from './roundProgress';

/** 면접에 올 사람인가 — 불합격 처리해도 자리는 남아 있어 따로 거른다. */
export function isAttending({ applicationResult }: InterviewRoundDetailMember): boolean {
  return applicationResult !== 'REJECTED';
}

export function attendingMembers(detail: InterviewRoundDetail): InterviewRoundDetailMember[] {
  return assignedMembers(detail).filter(isAttending);
}

/** 아직 끝나지 않은 첫 면접(진행 중 포함). 시작이 같아도 끝이 다를 수 있어 시간표의 묶음이 아니라 슬롯으로 본다. */
export function nextInterviewSlot(detail: InterviewRoundDetail, now: Date): InterviewRoundDetailSlot | undefined {
  const attendingSlotIds = new Set(attendingMembers(detail).map((member) => member.assignedSlotId));
  return detail.slots
    .filter((slot) => attendingSlotIds.has(slot.slotId) && parseKstInstant(slot.endTime) > now)
    .sort((left, right) => left.startTime.localeCompare(right.startTime))[0];
}

/** 일정표가 보일 날 — 고른 날, 고르지 않았으면 다음 면접이 있는 날, 모두 끝났으면 마지막 날. 아무도 없으면 undefined. */
export function shownScheduleDay(
  detail: InterviewRoundDetail,
  days: ScheduleDay[],
  chosenDateKey: string | null,
  now: Date,
): ScheduleDay | undefined {
  const nextDateKey = nextInterviewSlot(detail, now)?.startTime.slice(0, 10);
  return (
    days.find((day) => day.dateKey === chosenDateKey) ?? days.find((day) => day.dateKey === nextDateKey) ?? days.at(-1)
  );
}
