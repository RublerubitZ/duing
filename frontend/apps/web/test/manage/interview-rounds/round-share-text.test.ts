import { describe, expect, it } from 'vitest';

import type { InterviewRoundDetail, InterviewRoundDetailMember } from '@duing/types';

import { scheduleDays } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/[roundId]/_lib/roundProgress';
import { confirmedNoticeText, rosterText } from '@/app/manage/clubs/[clubId]/recruitments/[recruitmentId]/interview/rounds/[roundId]/_lib/roundShareText';

const member = (
  memberId: number, userName: string, assignedSlotId: number, applicationResult: InterviewRoundDetailMember['applicationResult'] = null,
): InterviewRoundDetailMember => ({
  memberId, applicationId: memberId, userName, studentId: `2026910${memberId}`, status: 'ASSIGNED', unresponded: false,
  alternativeAvailabilityText: null, selectedSlotCount: 1, assignedSlotId, applicationResult,
});
const slot = (slotId: number, startTime: string) => ({ slotId, startTime, endTime: startTime, capacity: 2, selectedCount: 0, assignedCount: 0 });
const daysOf = (members: InterviewRoundDetailMember[], slots: InterviewRoundDetail['slots']) =>
  scheduleDays({
    roundId: 30, title: '1차 면접', status: 'SCHEDULED', availabilityDeadline: null, location: null, requestSequence: 1, deadlinePassed: true,
    counts: { totalMemberCount: 0, invitedCount: 0, respondedCount: 0, noAvailableSlotCount: 0, assignedCount: 0, excludedCount: 0, unrespondedCount: 0 },
    members, slots,
  });

const DAYS = daysOf(
  [member(1, '최소율', 2), member(2, '김서연', 1), member(3, '박가온', 1), member(4, '한유나', 3)],
  [slot(1, '2027-01-05T17:00:00'), slot(2, '2027-01-05T17:30:00'), slot(3, '2027-01-07T09:00:00')],
);
const ROUND = { clubName: '코드브루', roundTitle: '1차 면접', location: '공학관 2201호' };

describe('rosterText — 운영진 단체방에 붙일 하루 명단', () => {
  it('그날의 이름을 시간순으로 적고 학번은 넣지 않는다', () => {
    expect(rosterText({ ...ROUND, day: DAYS[0]! })).toBe('[코드브루 1차 면접]\n1월 5일 (화) 공학관 2201호\n17:00 김서연, 박가온\n17:30 최소율');
  });

  it('동아리 이름을 모르면 라운드 이름만, 장소가 없으면 장소 미정이라 적는다', () => {
    expect(rosterText({ ...ROUND, clubName: null, location: null, day: DAYS[1]! })).toBe('[1차 면접]\n1월 7일 (목) 장소 미정\n09:00 한유나');
  });

  it('불합격 처리된 사람은 빼고, 그러면 아무도 없는 시각은 줄을 만들지 않는다', () => {
    const [day] = daysOf(
      [member(1, '김서연', 1), member(2, '박불합', 1, 'REJECTED'), member(3, '최불합', 2, 'REJECTED'), member(4, '이합격', 3, 'ACCEPTED')],
      [slot(1, '2027-01-05T17:00:00'), slot(2, '2027-01-05T17:30:00'), slot(3, '2027-01-05T18:00:00')],
    );
    expect(rosterText({ ...ROUND, day: day! })).toBe('[코드브루 1차 면접]\n1월 5일 (화) 공학관 2201호\n17:00 김서연\n18:00 이합격');
  });

  it('적을 사람이 없으면 글을 만들지 않는다', () => {
    const [day] = daysOf([member(1, '박불합', 1, 'REJECTED')], [slot(1, '2027-01-05T17:00:00')]);
    expect(rosterText({ ...ROUND, day: day! })).toBeNull();
  });
});

describe('confirmedNoticeText — 지원자 단체방에 붙일 확정 안내문', () => {
  const GUIDE = '두잉에 로그인해 마이페이지 > 지원현황에서 내 시간을 확인해 주세요.';

  it('면접 기간과 장소, 확인하는 곳을 적는다', () => {
    expect(confirmedNoticeText({ ...ROUND, days: DAYS })).toBe(
      `[코드브루] 1차 면접 일정이 정해졌습니다.\n1월 5일 (화) ~ 1월 7일 (목) · 공학관 2201호\n${GUIDE}`,
    );
  });

  it('하루뿐이면 그날만 적고, 동아리 이름을 모르면 대괄호째 뺀다', () => {
    expect(confirmedNoticeText({ ...ROUND, clubName: null, location: null, days: DAYS.slice(0, 1) })).toBe(
      `1차 면접 일정이 정해졌습니다.\n1월 5일 (화) · 장소 미정\n${GUIDE}`,
    );
  });

  it('해를 넘기는 면접은 양쪽 달을 적는다', () => {
    const days = daysOf([member(1, '김서연', 1), member(2, '박가온', 2)], [slot(1, '2026-12-31T17:00:00'), slot(2, '2027-01-01T09:00:00')]);
    expect(confirmedNoticeText({ ...ROUND, days }).split('\n')[1]).toBe('12월 31일 (목) ~ 1월 1일 (금) · 공학관 2201호');
    expect(rosterText({ ...ROUND, day: days[0]! })).toBe('[코드브루 1차 면접]\n12월 31일 (목) 공학관 2201호\n17:00 김서연');
  });
});
