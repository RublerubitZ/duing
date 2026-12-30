import { describe, expect, it } from 'vitest';
import type { ClubMember } from '@duing/types';

import { groupRoster } from '@/app/manage/clubs/[clubId]/members/check/_lib/rosterGroups';

const member = (memberId: number, overrides: Partial<ClubMember> = {}): ClubMember => ({
  memberId,
  userId: memberId + 100,
  name: `부원${memberId}`,
  studentId: `2241000${memberId}`,
  role: 'MEMBER',
  joinedAt: '2025-03-10T03:00:00Z',
  major: '사회복지학과',
  grade: 'SOPHOMORE',
  phoneMasked: null,
  generation: null,
  feeStatus: 'NONE',
  ...overrides,
});

const idsOf = (members: ClubMember[]) => members.map((each) => each.memberId);

describe('groupRoster', () => {
  it('졸업생 다음 휴학생을 먼저 묶고, 두 묶음 안에서는 서버 순서를 지킨다', () => {
    const { checkFirst, others } = groupRoster([
      member(1, { grade: 'ON_LEAVE', role: 'OFFICER' }),
      member(2, { role: 'OFFICER' }),
      member(3, { grade: 'GRADUATED' }),
      member(4, { grade: 'FRESHMAN' }),
      member(5, { grade: 'ON_LEAVE' }),
      member(6, { grade: 'GRADUATED' }),
    ]);

    expect(idsOf(checkFirst)).toEqual([3, 6, 1, 5]);
    expect(idsOf(others)).toEqual([2, 4]);
  });

  it('회장은 졸업생이어도 어느 묶음에도 없다', () => {
    expect(groupRoster([member(1, { role: 'LEADER', grade: 'GRADUATED' })])).toEqual({ checkFirst: [], others: [] });
    expect(idsOf(groupRoster([member(1, { role: 'LEADER' }), member(2)]).others)).toEqual([2]);
  });
});
