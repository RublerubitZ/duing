import type { JoinRequestSummary } from '@duing/types';
import { fn } from 'storybook/test';

import { JoinRequestTable } from '@/app/manage/clubs/[clubId]/members/requests/_components/JoinRequestTable';

import preview from '../../.storybook/preview';
import { desktop, mobile } from '../viewports';

const request: JoinRequestSummary = {
  joinRequestId: 1,
  userName: '김두잉',
  studentId: '22012345',
  major: '컴퓨터정보공학부',
  code: 'DUING12',
  generation: 12,
  status: 'PENDING',
  requestedAt: '2026-09-03T05:20:00Z',
  autoApproved: false,
};

const requests: JoinRequestSummary[] = [
  request,
  { ...request, joinRequestId: 2, userName: '남궁아름다운', major: '문화예술학부 시각디자인융합전공' },
  { ...request, joinRequestId: 3, userName: '이새내', major: '간호학과' },
];

const meta = preview.meta({
  component: JoinRequestTable,
  args: {
    requests,
    selectable: true,
    selectedIds: new Set([1]),
    onToggleSelect: fn(),
    onToggleAll: fn(),
    onOpenDetail: fn(),
    emptyMessage: '처리할 가입 요청이 없습니다.',
  },
});

export const Desktop = meta.story({ globals: desktop });
export const Mobile = meta.story({ globals: mobile });
export const Processed = meta.story({
  args: {
    selectable: false,
    requests: [
      { ...request, status: 'APPROVED', autoApproved: true },
      { ...request, joinRequestId: 2, userName: '이새내', status: 'REJECTED' },
    ],
  },
});
export const Empty = meta.story({ args: { requests: [] } });
