import { describe, expect, it } from 'vitest';

import type { InterviewRoundDetail, InterviewRoundDetailMember, InterviewRoundStatus } from '@duing/types';

import {
  activeMembers,
  assignedMembers,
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
