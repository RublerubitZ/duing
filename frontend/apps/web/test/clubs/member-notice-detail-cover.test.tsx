import { render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';

import { MemberNoticeDetailPage } from '@/app/clubs/[clubId]/member/notices/[noticeId]/_pages/MemberNoticeDetailPage';

const coverImageUrl = 'https://files.duings.com/notice/cover/a.png';

vi.mock('next/navigation', () => ({ useParams: () => ({ clubId: '1', noticeId: '2' }) }));
vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useClubNoticeDetailQuery: () => ({
    isLoading: false,
    isError: false,
    data: {
      title: '정기 모임 안내',
      createdAt: '2027-01-01T00:00:00Z',
      coverImageUrl,
      content: '본문',
      contentFormat: 'MARKDOWN',
    },
  }),
}));

it('회원 공지의 표지는 1080 폭으로 줄여 받는다', () => {
  render(<MemberNoticeDetailPage />);

  expect(screen.getByRole('img', { name: '정기 모임 안내' })).toHaveAttribute(
    'src',
    `/_next/image?url=${encodeURIComponent(coverImageUrl)}&w=1080&q=75`,
  );
});
