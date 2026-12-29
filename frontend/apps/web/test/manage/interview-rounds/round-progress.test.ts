import { describe, expect, it } from 'vitest';

import type { InterviewRoundDetail, InterviewRoundDetailMember, InterviewRoundDetailSlot, InterviewRoundStatus } from '@duing/types';

import {
  activeMembers,
  assignedMembers,
  busyNotice,
  busySlots,
  cancelNoticeCount,
  deadlineText,
} from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/[roundId]/_lib/roundProgress';

const member = (memberId: number, overrides: Partial<InterviewRoundDetailMember>): InterviewRoundDetailMember => ({
  memberId, applicationId: memberId, userName: `지원자${memberId}`, studentId: `2026000${memberId}`, status: 'RESPONDED',
  unresponded: false, alternativeAvailabilityText: null, selectedSlotCount: 1, assignedSlotId: null, applicationResult: null,
  ...overrides,
});
const round = (status: InterviewRoundStatus, members: InterviewRoundDetailMember[]): InterviewRoundDetail => ({
  roundId: 30, title: '1차 면접', status, availabilityDeadline: '2027-01-03T18:00:00', location: null, requestSequence: 1, deadlinePassed: false,
  counts: { totalMemberCount: 0, invitedCount: 0, respondedCount: 0, noAvailableSlotCount: 0, assignedCount: 0, excludedCount: 0, unrespondedCount: 0 },
  members, slots: [],
});
const memberIds = (members: InterviewRoundDetailMember[]) => members.map(({ memberId }) => memberId);

const MIXED_MEMBERS = [
  member(1, { assignedSlotId: 11 }),
  member(2, { assignedSlotId: 11, applicationResult: 'ACCEPTED' }),
  member(3, { status: 'EXCLUDED', assignedSlotId: 12 }),
  member(4, { status: 'NO_AVAILABLE_SLOT' }),
  member(5, { status: 'INVITED', applicationResult: 'REJECTED' }),
  member(6, { status: 'INVITED' }),
];

describe('라운드 멤버 세기', () => {
  it('제외된 사람은 빼고, 결과가 정해진 사람은 남긴다', () => {
    expect(memberIds(activeMembers(round('ASSIGNING', MIXED_MEMBERS)))).toEqual([1, 2, 4, 5, 6]);
  });

  it('배정된 사람은 자리를 가진 사람이다 — 결과가 정해졌어도 세고, 제외됐으면 자리가 남아 있어도 세지 않는다', () => {
    expect(memberIds(assignedMembers(round('ASSIGNING', MIXED_MEMBERS)))).toEqual([1, 2]);
  });

  it('취소 알림은 제외·결과 확정이 아닌 사람에게 간다. 초안은 아무도 요청을 받지 않아 0명이다', () => {
    expect(cancelNoticeCount(round('COLLECTING', MIXED_MEMBERS))).toBe(3);
    expect(cancelNoticeCount(round('ASSIGNING', MIXED_MEMBERS))).toBe(3);
    expect(cancelNoticeCount(round('DRAFT', MIXED_MEMBERS))).toBe(0);
  });
});

describe('마감까지 남은 날', () => {
  it.each([
    ['며칠 전', '2027-01-03T18:00:00', '2027-01-01T23:59:00+09:00', { state: 'upcoming', daysLeft: 2, dateTime: '1월 3일 (일) 18:00' }],
    ['해를 넘김', '2027-01-01T09:05:00', '2026-12-31T23:30:00+09:00', { state: 'upcoming', daysLeft: 1, dateTime: '1월 1일 (금) 09:05' }],
    ['한국은 이미 당일', '2027-01-03T18:00:00', '2027-01-02T16:00:00Z', { state: 'today', daysLeft: 0, dateTime: '1월 3일 (일) 18:00' }],
    ['마감 시각 정각', '2027-01-03T18:00:00', '2027-01-03T18:00:00+09:00', { state: 'today', daysLeft: 0, dateTime: '1월 3일 (일) 18:00' }],
    ['당일 마감 뒤', '2027-01-03T18:00:00', '2027-01-03T18:00:01+09:00', { state: 'passed', daysLeft: 0, dateTime: '1월 3일 (일) 18:00' }],
    ['다음 날', '2027-01-03T00:00:00', '2027-01-04T00:00:00+09:00', { state: 'passed', daysLeft: -1, dateTime: '1월 3일 (일) 00:00' }],
  ])('%s', (_case, deadline, now, expected) => {
    expect(deadlineText(deadline, new Date(now))).toEqual(expected);
  });
});

const slot = (slotId: number, startTime: string, overrides: Partial<InterviewRoundDetailSlot> = {}): InterviewRoundDetailSlot => ({
  slotId, startTime: `${startTime}:00`, endTime: `${startTime.slice(0, 14)}59:00`, capacity: 2, selectedCount: 0, assignedCount: 0, ...overrides,
});

describe('몰린 시간', () => {
  it('정원의 두 배를 넘게 고른 시간만, 많이 고른 순으로 두 개까지 고른다', () => {
    const slots = [
      slot(1, '2027-01-05T17:00', { selectedCount: 5 }),
      slot(2, '2027-01-05T17:30', { selectedCount: 9 }),
      slot(3, '2027-01-05T18:00', { selectedCount: 4 }),
      slot(4, '2027-01-05T18:30', { selectedCount: 8, capacity: 4 }),
      slot(5, '2027-01-05T19:00', { selectedCount: 6 }),
    ];
    expect(busySlots(slots).map(({ slotId }) => slotId)).toEqual([2, 5]);
  });

  const busy = (slotId: number, startTime: string, selectedCount: number) => slot(slotId, startTime, { selectedCount });
  it.each([
    ['없음', [slot(1, '2027-01-05T17:00', { selectedCount: 4 })], null],
    ['하나', [busy(1, '2027-01-05T17:00', 5)], '5일 17:00에'],
    ['같은 날 둘', [busy(1, '2027-01-05T17:30', 9), busy(2, '2027-01-05T18:00', 8)], '5일 17:30과 18:00에'],
    ['정각은 와로 잇는다', [busy(1, '2027-01-05T17:30', 8), busy(2, '2027-01-05T18:00', 9)], '5일 18:00와 17:30에'],
    ['다른 날 둘', [busy(1, '2027-01-05T17:30', 9), busy(2, '2027-01-06T18:00', 8)], '5일 17:30과 6일 18:00에'],
    ['해를 넘김', [busy(1, '2026-12-31T17:30', 9), busy(2, '2027-01-01T18:00', 8)], '12월 31일 17:30과 1월 1일 18:00에'],
  ])('안내 — %s', (_case, slots, when) => {
    expect(busyNotice(slots)).toBe(when && `${when} 몰렸습니다. 시간을 더 열면 더 많이 배정할 수 있습니다.`);
  });
});
