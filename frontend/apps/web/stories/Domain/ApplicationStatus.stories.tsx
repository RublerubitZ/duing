import { fn } from 'storybook/test';

import { ApplyRow } from '@/app/me/applications/_components/ApplyRow';
import { StatusBadge } from '@/app/me/applications/_components/StatusBadge';

import preview from '../../.storybook/preview';
import { desktop, mobile, noControls } from '../shared';

import type { App, AppStatus } from '@/app/me/applications/_constants/data';

const STATUSES: AppStatus[] = [
  'applied', 'interview-pending', 'interview-scheduled', 'passed', 'failed', 'closed-unresolved', 'deactivation-ended',
];

const app: App = {
  id: '1',
  name: '두잉 개발 동아리',
  cat: '학술',
  tag: '사이드 프로젝트 모임',
  appliedDate: '2026.09.03',
  appliedAt: '2026-09-03',
  division: '중앙',
  department: '',
  files: [],
  memo: '',
  steps: [
    { label: '심사', date: '09.03', state: 'done' },
    { label: '면접', date: '09.20', state: 'current' },
    { label: '최종 결과', date: '09.25', state: 'pending' },
  ],
  status: 'interview-scheduled',
  right: { eyebrow: '면접일', value: '09.20', sub: '14:00' },
  logo: { kind: 'wordmark', text: '두', bg: '#1F4A36', fg: '#fff' },
};

const meta = preview.meta({ component: ApplyRow, args: { app, isActive: false, onOpen: fn() } });

export const Desktop = meta.story({ globals: desktop });
export const Mobile = meta.story({ globals: mobile });
export const Rejected = meta.story({
  args: {
    app: {
      ...app,
      status: 'failed',
      right: null,
      steps: [
        { label: '심사', date: '09.03', state: 'done' },
        { label: '면접', date: '09.20', state: 'done' },
        { label: '최종 결과', date: '09.25', state: 'failed' },
      ],
    },
  },
});
export const Badges = meta.story({
  parameters: noControls,
  render: () => (
    <div className="flex flex-wrap gap-2">
      {STATUSES.map((status) => (
        <StatusBadge key={status} status={status} />
      ))}
    </div>
  ),
});
