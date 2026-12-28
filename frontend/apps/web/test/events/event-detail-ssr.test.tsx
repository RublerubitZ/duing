/**
 * @vitest-environment node
 */
import { renderToString } from 'react-dom/server';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, publicEventKeys } from '@duing/hooks';

vi.mock('next/navigation', () => ({
  useParams: () => ({ eventId: '5' }),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/app/_components/FavoriteToggleButton', () => ({ FavoriteToggleButton: () => null }));

import { PublicEventDetailPage } from '@/app/events/[eventId]/_pages/PublicEventDetailPage';

describe('행사 상세 — 서버 HTML', () => {
  it('본문과 신청 버튼은 담고, 날짜에 따라 바뀌는 배지는 담지 않는다 — HTML 이 하루 묵는다', () => {
    const queryClient = new QueryClient();
    queryClient.setQueryData(publicEventKeys.detail(5), {
      id: 5, clubId: 7, clubName: '소리터', clubLogoUrl: null, clubLogoThumbnailUrl: null, title: '정기공연',
      startAt: '2020-03-13T18:00:00', endAt: '2020-03-13T20:00:00', location: '학생회관 소극장',
      posterImageUrl: 'https://files.duings.com/event/5.jpg', description: '누구나 오세요', linkUrl: 'https://forms.gle/abc',
    }, { updatedAt: 0 });

    const html = renderToString(
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={createApiClient({ baseUrl: 'http://localhost:8080/api/v1' })}>
          <PublicEventDetailPage />
        </ApiClientProvider>
      </QueryClientProvider>,
    );

    expect(html).toContain('정기공연');
    expect(html).toContain('누구나 오세요');
    expect(html).toContain('신청·예매하러 가기');
    expect(html).not.toContain('종료');
  });
});
