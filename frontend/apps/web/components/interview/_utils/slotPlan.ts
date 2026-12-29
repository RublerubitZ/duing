import { addDaysIso } from '@duing/hooks';

import { generateRoundSlotsFromPattern, type RoundSlotEntry } from './generateSlotsFromPattern';

/** 서버가 한 번에 받는 슬롯 수(CreateInterviewSlotsRequest). */
export const MAX_SLOTS_PER_REQUEST = 500;

export type MultiDaySlotInput = {
  /** 고른 날 'YYYY-MM-DD' — 고른 순서 */
  dates: string[];
  startTime: string;
  endTime: string;
  /** 숫자 두 칸은 적은 글 그대로 둔다 — 지우는 동안의 빈칸을 숫자로 채우면 2명을 3명으로 고치다 13명이 된다. */
  durationMinutes: string;
  capacity: string;
};

export const EMPTY_MULTI_DAY_SLOT_INPUT: MultiDaySlotInput = {
  dates: [],
  startTime: '',
  endTime: '',
  durationMinutes: '30',
  capacity: '2',
};

type MultiDaySlotPlan = {
  slots: RoundSlotEntry[];
  /** 이미 있어서 뺀 수 */
  skippedCount: number;
  /** 만들 수 없는 까닭 */
  problem: string | null;
};

/** 그 날짜가 든 주의 월~일. 입력이 달력 날짜뿐이라 UTC 요일로 계산해도 기기 시간대와 무관하다. */
export function weekDates(anchorDate: string): string[] {
  const weekday = new Date(`${anchorDate}T00:00:00Z`).getUTCDay(); // 0 = 일요일
  const monday = addDaysIso(anchorDate, -((weekday + 6) % 7));
  return Array.from({ length: 7 }, (_, index) => addDaysIso(monday, index));
}

/** 고른 채 자정을 넘긴 날을 뺀다. */
export function withoutPastDates(input: MultiDaySlotInput, today: string): MultiDaySlotInput {
  return { ...input, dates: input.dates.filter((date) => date >= today) };
}

export function seatCount(slots: { capacity: number }[]): number {
  return slots.reduce((total, slot) => total + slot.capacity, 0);
}

export function withoutExisting(
  candidates: RoundSlotEntry[],
  existing: { startTime: string; endTime: string }[],
): RoundSlotEntry[] {
  const existingTimes = new Set(existing.map((slot) => `${slot.startTime}~${slot.endTime}`));
  return candidates.filter((slot) => !existingTimes.has(`${slot.startTime}~${slot.endTime}`));
}

/** 고른 날마다 같은 시간 범위로 나눈 슬롯 — 이미 있는 시간은 뺀다. */
export function planMultiDaySlots(
  input: MultiDaySlotInput,
  existing: { startTime: string; endTime: string }[],
): MultiDaySlotPlan {
  const blocked = (problem: string): MultiDaySlotPlan => ({ slots: [], skippedCount: 0, problem });
  const { dates, startTime, endTime } = input;
  const durationMinutes = Number(input.durationMinutes);
  const capacity = Number(input.capacity);

  if (dates.length === 0 || !startTime || !endTime) {
    return blocked('날짜와 시각을 모두 입력해주세요.');
  }
  if (!Number.isInteger(durationMinutes) || durationMinutes < 5 || durationMinutes > 240) {
    return blocked('면접 시간은 5~240분 사이로 입력해주세요.');
  }
  if (!Number.isInteger(capacity) || capacity < 1 || capacity > 20) {
    return blocked('한 번에 보는 인원은 1~20명 사이로 입력해주세요.');
  }

  const candidates: RoundSlotEntry[] = [];
  for (const date of [...dates].sort()) {
    const generated = generateRoundSlotsFromPattern({ date, startTime, endTime, durationMinutes, capacity });
    if (!generated.ok) return blocked(generated.reason);
    candidates.push(...generated.slots);
  }
  if (candidates.length === 0) {
    return blocked('입력한 시간 범위로 생성 가능한 슬롯이 없습니다. 시간 범위와 면접 시간을 확인해주세요.');
  }

  const slots = withoutExisting(candidates, existing);
  return {
    slots,
    skippedCount: candidates.length - slots.length,
    problem: slots.length === 0 ? '고른 시간은 모두 이미 있습니다. 날이나 시간을 바꿔 주세요.' : null,
  };
}
