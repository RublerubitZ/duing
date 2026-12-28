import { fn } from 'storybook/test';

import { MemberTable } from '@/app/manage/clubs/[clubId]/members/_components/MemberTable';

import preview from '../../.storybook/preview';
import { desktop, mobile } from '../shared';

import type { ClubMember } from '@duing/types';

const leader: ClubMember = {
  memberId: 1,
  userId: 101,
  name: '김두잉',
  studentId: '22012345',
  role: 'LEADER',
  joinedAt: '2024-03-04',
  major: '컴퓨터정보공학부',
  grade: 'SENIOR',
  phoneMasked: '010-****-5678',
  generation: 12,
  feeStatus: 'PAID',
};

const members: ClubMember[] = [
  leader,
  {
    ...leader,
    memberId: 2,
    userId: 102,
    name: '남궁아름다운',
    role: 'OFFICER',
    major: '문화예술학부 시각디자인융합전공',
    grade: 'JUNIOR',
    feeStatus: 'UNPAID',
  },
  { ...leader, memberId: 3, userId: 103, name: '이새내', role: 'MEMBER', grade: 'FRESHMAN', phoneMasked: null, generation: null, feeStatus: 'NONE' },
];

const meta = preview.meta({
  component: MemberTable,
  args: {
    members,
    useGeneration: true,
    selectedIds: new Set<number>(),
    onToggleSelect: fn(),
    onToggleAll: fn(),
    onOpenDetail: fn(),
  },
});

export const Desktop = meta.story({ globals: desktop });
export const Mobile = meta.story({ globals: mobile });
export const Selected = meta.story({ args: { selectedIds: new Set([1, 2]) } });
export const ReadOnly = meta.story({ args: { selectable: false } });
export const Empty = meta.story({ args: { members: [], query: '없는 이름' } });
