import { fn } from 'storybook/test';

import { ConsoleCard } from '@/app/admin/_components/ConsoleCard';
import { EmptyState } from '@/app/admin/_components/EmptyState';
import { ErrorState as LoadErrorState } from '@/app/admin/_components/ErrorState';

import preview from '../../.storybook/preview';
import { noControls } from '../shared';

const meta = preview.meta({
  component: EmptyState,
  args: { title: '접수된 신고가 없습니다', body: '새 신고가 들어오면 여기에 표시됩니다.' },
  decorators: [
    (Story) => (
      <ConsoleCard>
        <Story />
      </ConsoleCard>
    ),
  ],
});

export const Empty = meta.story({});
export const WithAction = meta.story({
  args: {
    action: (
      <button type="button" className="btn btn-primary btn-sm">
        공지 작성
      </button>
    ),
  },
});
export const ErrorState = meta.story({
  parameters: noControls,
  name: 'Error',
  render: () => <LoadErrorState message="목록을 불러오지 못했습니다." onRetry={fn()} />,
});
export const InlineError = meta.story({
  parameters: noControls,
  render: () => <LoadErrorState variant="inline" message="일부 집계를 불러오지 못했습니다." onRetry={fn()} />,
});
