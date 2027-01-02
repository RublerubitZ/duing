import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import type { CalEvent } from '@duing/types';

import { EventDetailModal } from '@/app/calendar/_components/EventDetailModal';

const coverImageUrl = 'https://files.duings.com/global-event/cover/a.png';

vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useGlobalEventDetailQuery: () => ({
    isLoading: false,
    isError: false,
    data: { title: '봄 축제', coverImageUrl, description: null, linkUrl: null },
  }),
}));

it('학교 행사 창의 표지는 1080 폭으로 줄여 받는다', () => {
  const event: CalEvent = {
    id: 'global-1',
    title: '봄 축제',
    date: '2027-04-01',
    time: '하루 종일',
    place: '',
    club: '',
    kind: 'festival',
    accent: 'sage',
    sourceType: 'global',
    sourceId: 1,
  };
  render(<EventDetailModal event={event} open isAdmin={false} onClose={vi.fn()} />);

  expect(screen.getByRole('img', { name: '봄 축제' })).toHaveAttribute(
    'src',
    `/_next/image?url=${encodeURIComponent(coverImageUrl)}&w=1080&q=75`,
  );
});
