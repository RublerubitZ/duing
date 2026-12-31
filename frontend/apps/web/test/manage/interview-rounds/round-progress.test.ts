import { describe, expect, it } from 'vitest';

import type {
  InterviewRoundDetail,
  InterviewRoundDetailMember,
  InterviewRoundDetailSlot,
  InterviewRoundStatus,
  UnresolvedMembersPayload,
} from '@duing/types';

import {
  activeMembers,
  assignedMembers,
  busyNotice,
  busySlots,
  cancelNoticeCount,
  deadlineText,
  formatDayRange,
  matchesRemaining,
  remainingMembers,
  remainingReason,
  scheduleDays,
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

  it('남은 사람은 자리를 갖지 않은 사람이다 — 제외된 사람은 빼고, 결과가 정해진 사람은 남긴다', () => {
    expect(memberIds(remainingMembers(round('ASSIGNING', MIXED_MEMBERS)))).toEqual([4, 5, 6]);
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

describe('남은 까닭', () => {
  it.each([
    [{ status: 'NO_AVAILABLE_SLOT', alternativeAvailabilityText: '평일 저녁만 됩니다.' }, '되는 시간 없음 · 평일 저녁만 됩니다.'],
    [{ status: 'NO_AVAILABLE_SLOT' }, '되는 시간 없음'],
    [{ status: 'INVITED' }, '답하지 않음'],
    [{ status: 'RESPONDED' }, '답했지만 아직 못 정함'],
  ] satisfies [Partial<InterviewRoundDetailMember>, string][])('%o', (overrides, reason) => {
    expect(remainingReason(member(1, overrides))).toBe(reason);
  });
});

describe('시간표', () => {
  const scheduleOf = (slots: InterviewRoundDetailSlot[], members: InterviewRoundDetailMember[]) => scheduleDays({ ...round('ASSIGNING', members), slots });
  const outline = (days: ReturnType<typeof scheduleDays>) =>
    days.map(({ dateKey, label, count, times }) => [dateKey, label, count, times.map((time) => [time.startTime.slice(11, 16), memberIds(time.members)])]);

  it('자리를 가진 사람만 날짜·시각 순으로 모은다 — 빈 시간은 없고, 같은 시간이 둘이면 합친다', () => {
    const slots = [
      slot(21, '2027-01-07T17:00'), slot(12, '2027-01-05T18:00'), slot(11, '2027-01-05T17:00'),
      slot(13, '2027-01-05T18:00'), slot(14, '2027-01-05T19:00'),
    ];
    const days = scheduleOf(slots, [
      member(1, { assignedSlotId: 12 }), member(2, { assignedSlotId: 21 }), member(3, { assignedSlotId: 11 }),
      member(4, { assignedSlotId: 13 }), member(5, {}), member(6, { status: 'EXCLUDED', assignedSlotId: 14 }),
    ]);
    expect(outline(days)).toEqual([
      ['2027-01-05', '5일 (화)', 3, [['17:00', [3]], ['18:00', [1, 4]]]],
      ['2027-01-07', '7일 (목)', 1, [['17:00', [2]]]],
    ]);
    expect(formatDayRange(days)).toBe('1월 5일 (화) ~ 1월 7일 (목)');
  });

  it('해를 넘기면 12월이 앞이고, 달까지 적는다', () => {
    const days = scheduleOf(
      [slot(2, '2027-01-01T09:00'), slot(1, '2026-12-31T17:00')],
      [member(1, { assignedSlotId: 2 }), member(2, { assignedSlotId: 1 })],
    );
    expect(days.map(({ label }) => label)).toEqual(['12월 31일 (목)', '1월 1일 (금)']);
    expect(formatDayRange(days)).toBe('12월 31일 (목) ~ 1월 1일 (금)');
  });

  it('하루뿐이면 기간은 그날만, 아무도 정해지지 않았으면 비어 있다', () => {
    const days = scheduleOf([slot(1, '2027-01-05T17:00')], [member(1, { assignedSlotId: 1 })]);
    expect(formatDayRange(days)).toBe('1월 5일 (화)');
    expect(scheduleOf([slot(1, '2027-01-05T17:00')], [member(1, {})])).toEqual([]);
    expect(formatDayRange([])).toBe('');
  });
});

describe('확정이 거절된 명단이 화면이 보여 준 남은 사람과 같은가', () => {
  const FULL = slot(1, '2027-01-05T17:00', { capacity: 1, assignedCount: 1 });
  const FREE = slot(2, '2027-01-05T18:00', { capacity: 1, assignedCount: 0 });
  const unresolved = (unresponded: number[], responded: [number, number[]][]): UnresolvedMembersPayload => ({
    code: 'INTERVIEW_ROUND_HAS_UNRESOLVED_MEMBERS',
    unresponded: unresponded.map((applicationId) => ({ applicationId, applicantName: '', memberStatus: 'INVITED' })),
    respondedUnassigned: responded.map(([applicationId, selectedSlotIds]) => ({ applicationId, applicantName: '', selectedSlotIds })),
  });
  const fresh = (overrides: Partial<InterviewRoundDetailMember> = {}, others: InterviewRoundDetailMember[] = []) => ({
    ...round('ASSIGNING', [member(1, {}), member(2, overrides), ...others]),
    slots: [FULL, FREE],
  });

  it.each([
    ['같은 사람, 고른 시간이 모두 참', unresolved([1], [[2, [1]]]), [2, 1], fresh(), true],
    ['한 사람이 더 있음', unresolved([1, 3], [[2, [1]]]), [1, 2], fresh(), false],
    ['한 사람이 빠짐', unresolved([1], []), [1, 2], fresh(), false],
    ['수는 같지만 다른 사람', unresolved([3], [[2, [1]]]), [1, 2], fresh(), false],
    ['고른 시간에 빈자리가 있음', unresolved([1], [[2, [1, 2]]]), [1, 2], fresh(), false],
    ['빈자리가 있어도 결과가 정해진 지원', unresolved([1], [[2, [1, 2]]]), [1, 2], fresh({ applicationResult: 'REJECTED' }), true],
    ['거절된 뒤 다른 사람의 배정이 풀림', unresolved([1], [[2, [1]]]), [1, 2], fresh({}, [member(3, {})]), false],
    ['거절된 뒤 남은 사람이 배정됨', unresolved([1], [[2, [1]]]), [1, 2], fresh({ assignedSlotId: 2 }), false],
  ])('%s', (_case, payload, shownIds, freshDetail, expected) => {
    expect(matchesRemaining(payload, shownIds, freshDetail)).toBe(expected);
  });
});
