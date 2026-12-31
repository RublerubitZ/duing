import { describe, expect, it } from 'vitest';

import {
  planMultiDaySlots,
  seatCount,
  weekDates,
  withoutExisting,
  type MultiDaySlotInput,
} from '@/components/interview/_utils/slotPlan';

const input = (overrides: Partial<MultiDaySlotInput> = {}): MultiDaySlotInput => ({
  dates: ['2027-01-05', '2027-01-06', '2027-01-07'],
  startTime: '17:00',
  endTime: '21:00',
  durationMinutes: '30',
  capacity: '2',
  ...overrides,
});

describe('weekDates — 그 날짜가 든 주의 월~일', () => {
  it('월요일과 일요일 모두 같은 주를 준다', () => {
    const week = ['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10'];
    expect(weekDates('2027-01-04')).toEqual(week);
    expect(weekDates('2027-01-10')).toEqual(week);
  });

  it('12월과 1월이 섞인 주도 이어진다', () => {
    expect(weekDates('2027-01-01')).toEqual([
      '2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03',
    ]);
  });
});

describe('withoutExisting', () => {
  it('시작과 끝이 모두 같은 시간만 뺀다', () => {
    const candidates = [
      { startTime: '2027-01-05T17:00:00', endTime: '2027-01-05T17:30:00', capacity: 2 },
      { startTime: '2027-01-05T17:30:00', endTime: '2027-01-05T18:00:00', capacity: 2 },
    ];
    expect(
      withoutExisting(candidates, [
        { startTime: '2027-01-05T17:00:00', endTime: '2027-01-05T17:30:00' },
        { startTime: '2027-01-05T17:30:00', endTime: '2027-01-05T18:30:00' },
      ]),
    ).toEqual([candidates[1]]);
  });
});

describe('planMultiDaySlots', () => {
  it('3일 × 8칸 × 2명은 48자리다', () => {
    const plan = planMultiDaySlots(input(), []);
    expect(plan.problem).toBeNull();
    expect(plan.slots).toHaveLength(24);
    expect(seatCount(plan.slots)).toBe(48);
  });

  it('날을 고른 순서와 상관없이 날짜 순으로 만든다', () => {
    const plan = planMultiDaySlots(input({ dates: ['2027-01-01', '2026-12-31'], endTime: '17:30' }), []);
    expect(plan.slots).toEqual([
      { startTime: '2026-12-31T17:00:00', endTime: '2026-12-31T17:30:00', capacity: 2 },
      { startTime: '2027-01-01T17:00:00', endTime: '2027-01-01T17:30:00', capacity: 2 },
    ]);
  });

  it('이미 있는 시간은 빼고 몇 개를 뺐는지 알려 준다', () => {
    const plan = planMultiDaySlots(input(), [{ startTime: '2027-01-06T17:00:00', endTime: '2027-01-06T17:30:00' }]);
    expect(plan).toMatchObject({ skippedCount: 1, problem: null });
    expect(plan.slots).toHaveLength(23);
  });

  it('모두 이미 있으면 만들 것이 없다고 한다', () => {
    const oneSlot = input({ dates: ['2027-01-05'], endTime: '17:30' });
    const plan = planMultiDaySlots(oneSlot, planMultiDaySlots(oneSlot, []).slots);
    expect(plan).toEqual({ slots: [], skippedCount: 1, problem: '고른 시간은 모두 이미 있습니다. 날이나 시간을 바꿔 주세요.' });
  });

  it.each([
    ['날을 고르지 않음', { dates: [] }, '날짜와 시각을 모두 입력해주세요.'],
    ['끝 시각 없음', { endTime: '' }, '날짜와 시각을 모두 입력해주세요.'],
    ['몇 분을 지운 빈칸', { durationMinutes: '' }, '면접 시간은 5~240분 사이로 입력해주세요.'],
    ['4분', { durationMinutes: '4' }, '면접 시간은 5~240분 사이로 입력해주세요.'],
    ['241분', { durationMinutes: '241' }, '면접 시간은 5~240분 사이로 입력해주세요.'],
    ['몇 명을 지운 빈칸', { capacity: '' }, '한 번에 보는 인원은 1~20명 사이로 입력해주세요.'],
    ['2.5명', { capacity: '2.5' }, '한 번에 보는 인원은 1~20명 사이로 입력해주세요.'],
    ['21명', { capacity: '21' }, '한 번에 보는 인원은 1~20명 사이로 입력해주세요.'],
    ['끝이 시작보다 빠름', { endTime: '16:00' }, '종료 시각은 시작 시각보다 늦어야 합니다. 자정을 넘는 범위는 지원하지 않습니다.'],
    ['범위가 한 번보다 짧음', { endTime: '17:20' }, '입력한 시간 범위로 생성 가능한 슬롯이 없습니다. 시간 범위와 면접 시간을 확인해주세요.'],
  ])('%s — 만들지 않고 까닭을 준다', (_label, overrides, problem) => {
    expect(planMultiDaySlots(input(overrides), [])).toEqual({ slots: [], skippedCount: 0, problem });
  });
});
