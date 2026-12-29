import { daysUntilKst, kstDateTimeFormatter, parseKstInstant } from '@duing/hooks';
import type { InterviewRoundDetail, InterviewRoundDetailMember, InterviewRoundDetailSlot } from '@duing/types';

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

/** 지금 다시 알릴 수 있는 사람 수 — 마감이 지나면 답할 수 없어 0 이다. */
export function remindableCount({ counts, deadlinePassed }: InterviewRoundDetail): number {
  return deadlinePassed ? 0 : counts.invitedCount;
}

/** 고른 사람이 볼 수 있는 인원의 두 배를 넘은 시간. */
export function isBusySlot({ selectedCount, capacity }: InterviewRoundDetailSlot): boolean {
  return selectedCount > capacity * 2;
}

/** 몰린 시간 — 많이 고른 순으로 두 개까지. */
export function busySlots(slots: InterviewRoundDetailSlot[]): InterviewRoundDetailSlot[] {
  return slots
    .filter(isBusySlot)
    .sort((left, right) => right.selectedCount - left.selectedCount)
    .slice(0, 2);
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

/** '5일'·'화'·'17:00' — 날짜들의 달이 다르면 withMonth 로 '1월 5일'. */
function dateWords(value: string, withMonth: boolean) {
  const { month, day, weekday, hour, minute } = Object.fromEntries(
    DEADLINE_FORMATTER.formatToParts(parseKstInstant(value)).map((part) => [part.type, part.value]),
  );
  return { date: withMonth ? `${month}월 ${day}일` : `${day}일`, weekday, time: `${hour}:${minute}` };
}

/** 달이 다른 날짜가 섞였는가 — 섞였으면 날만 적어서는 앞뒤를 알 수 없다. */
function spansMonths(dates: string[]): boolean {
  return new Set(dates.map((date) => date.slice(0, 7))).size > 1;
}

/** 면접 시간마다의 짧은 이름 '5일 17:00' — 이 라운드의 시간들이 달을 넘으면 '1월 5일 17:00'. */
export function slotStartLabels(slots: InterviewRoundDetailSlot[]): Map<number, string> {
  const withMonth = spansMonths(slots.map((slot) => slot.startTime));
  return new Map(
    slots.map((slot) => {
      const { date, time } = dateWords(slot.startTime, withMonth);
      return [slot.slotId, `${date} ${time}`];
    }),
  );
}

/** 몰린 시간을 적은 안내 — 몰린 시간이 없으면 null. */
export function busyNotice(slots: InterviewRoundDetailSlot[]): string | null {
  const withMonth = spansMonths(slots.map((slot) => slot.startTime));
  const [first, second] = busySlots(slots).map((slot) => dateWords(slot.startTime, withMonth));
  if (!first) return null;
  const firstTime = `${first.date} ${first.time}`;
  // '열여덟 시와', '열일곱 시 삼십 분과' — 정각만 받침 없이 끝난다.
  const joined = second
    ? `${firstTime}${first.time.endsWith(':00') ? '와' : '과'} ${second.date === first.date ? second.time : `${second.date} ${second.time}`}`
    : firstTime;
  return `${joined}에 몰렸습니다. 시간을 더 열면 더 많이 배정할 수 있습니다.`;
}
