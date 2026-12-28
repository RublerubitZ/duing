import { DashboardCard } from '@/components/dashboard/DashboardCard';

import preview from '../../.storybook/preview';
import { noControls } from '../shared';

const meta = preview.meta({
  component: DashboardCard,
  args: {
    title: '오늘 일정',
    emptyText: '오늘 일정이 없어요.',
    children: <p className="text-sm text-charcoal-2">14:00 신입 부원 면접</p>,
  },
});

export const Default = meta.story({});
export const Loading = meta.story({ args: { isLoading: true } });
export const Empty = meta.story({ args: { isEmpty: true } });
export const ErrorState = meta.story({ name: 'Error', args: { isError: true, isEmpty: true } });
export const PartialError = meta.story({ args: { isError: true } });

// 가장 단순한 카드는 .card 클래스 하나로 쓴다.
export const Plain = meta.story({ parameters: noControls, render: () => <div className="card p-4 text-sm">흰 면으로만 가르는 카드</div> });
