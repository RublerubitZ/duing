import { describe, expect, it } from 'vitest';

import type { InterviewRoundDetail, InterviewRoundDetailMember } from '@duing/types';

import { scheduleDays } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/[roundId]/_lib/roundProgress';
import {
  attendingMembers,
  nextInterviewSlot,
  shownScheduleDay,
} from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/[roundId]/_lib/roundSchedule';

const member = (memberId: number, assignedSlotId: number, overrides: Partial<InterviewRoundDetailMember> = {}): InterviewRoundDetailMember => ({
  memberId, applicationId: memberId, userName: `지원자${memberId}`, studentId: `2026000${memberId}`, status: 'ASSIGNED', unresponded: false,
  alternativeAvailabilityText: null, selectedSlotCount: 1, assignedSlotId, applicationResult: null, ...overrides,
});
const slot = (slotId: number, startTime: string, endTime: string) => ({
  slotId, startTime: `${startTime}:00`, endTime: `${endTime}:00`, capacity: 2, selectedCount: 0, assignedCount: 0,
});
const SLOTS = [
  slot(3, '2027-01-07T17:00', '2027-01-07T17:30'), slot(1, '2027-01-05T17:00', '2027-01-05T17:30'), slot(2, '2027-01-06T17:00', '2027-01-06T17:30'),
];
const roundOf = (members: InterviewRoundDetailMember[], slots = SLOTS): InterviewRoundDetail => ({
  roundId: 30, title: '1차 면접', status: 'SCHEDULED', availabilityDeadline: null, location: null, requestSequence: 1, deadlinePassed: true,
  counts: { totalMemberCount: 0, invitedCount: 0, respondedCount: 0, noAvailableSlotCount: 0, assignedCount: 0, excludedCount: 0, unrespondedCount: 0 },
  members, slots,
});
const at = (time: string) => new Date(`${time}:00+09:00`);
const nextSlotId = (round: InterviewRoundDetail, time: string) => nextInterviewSlot(round, at(time))?.slotId;
const shownDateKey = (round: InterviewRoundDetail, chosen: string | null, time: string) =>
  shownScheduleDay(round, scheduleDays(round), chosen, at(time))?.dateKey;

describe('attendingMembers — 면접에 올 사람', () => {
  it('불합격 처리된 사람과 빠진 사람은 빼고, 합격 처리된 사람은 남긴다', () => {
    const round = roundOf([
      member(1, 1), member(2, 1, { applicationResult: 'REJECTED' }), member(3, 2, { applicationResult: 'ACCEPTED' }), member(4, 2, { status: 'EXCLUDED' }),
    ]);
    expect(attendingMembers(round).map(({ memberId }) => memberId)).toEqual([1, 3]);
  });
});

describe('nextInterviewSlot — 다음 면접', () => {
  const ROUND = roundOf([member(1, 1), member(2, 3)]);

  it.each([
    ['시작 전', '2027-01-05T16:00', 1], ['진행 중', '2027-01-05T17:29', 1], ['끝나는 시각이면 다음으로', '2027-01-05T17:30', 3],
    ['모두 끝남', '2027-01-07T17:30', undefined],
  ])('%s', (_when, time, slotId) => {
    expect(nextSlotId(ROUND, time)).toBe(slotId);
  });

  it('불합격 처리된 사람만 남은 시간은 건너뛴다', () => {
    expect(nextSlotId(roundOf([member(1, 1, { applicationResult: 'REJECTED' }), member(2, 2)]), '2027-01-05T12:00')).toBe(2);
  });

  it('같은 때 시작한 시간 가운데 늦게 끝나는 것이 남아 있으면 그것이다', () => {
    const slots = [slot(1, '2027-01-05T17:00', '2027-01-05T17:30'), slot(2, '2027-01-05T17:00', '2027-01-05T18:00')];
    expect(nextSlotId(roundOf([member(1, 1), member(2, 2)], slots), '2027-01-05T17:40')).toBe(2);
  });
});

describe('shownScheduleDay — 일정표가 보일 날', () => {
  const ROUND = roundOf([member(1, 1), member(2, 2), member(3, 3)]);

  it.each([
    ['고르지 않으면 다음 면접 날', null, '2027-01-06T09:00', '2027-01-06'],
    ['고른 날은 지나도 그대로', '2027-01-05', '2027-01-07T09:00', '2027-01-05'],
    ['고른 날의 면접이 없어졌으면 다음 면접 날', '2027-01-04', '2027-01-05T09:00', '2027-01-05'],
    ['모두 끝났으면 마지막 날', null, '2027-01-08T09:00', '2027-01-07'],
  ])('%s', (_case, chosen, time, dateKey) => {
    expect(shownDateKey(ROUND, chosen, time)).toBe(dateKey);
  });

  it('아무도 없으면 없다', () => {
    expect(shownDateKey(roundOf([]), null, '2027-01-05T09:00')).toBeUndefined();
  });
});
