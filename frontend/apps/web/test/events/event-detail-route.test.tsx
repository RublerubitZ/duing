import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const { fetchPublicEventDetailMock } = vi.hoisted(() => ({ fetchPublicEventDetailMock: vi.fn() }));
vi.mock('@/app/_lib/public-content', () => ({ fetchPublicEventDetail: fetchPublicEventDetailMock }));
// 클라이언트 트리 대신 캐시에 심긴 상세를 그대로 보여 주는 탐침.
vi.mock('@/app/events/[eventId]/_pages/PublicEventDetailPage', async () => {
  const { createElement } = await import('react');
  const { useQueryClient } = await import('@tanstack/react-query');
  return {
    PublicEventDetailPage: function Probe() {
      const state = useQueryClient().getQueryState<{ title: string }>(['public-events', 'detail', 5]);
      return createElement('p', { 'data-testid': 'probe' }, state?.data ? `${state.data.title}|${state.dataUpdatedAt}` : 'no-seed');
    },
  };
});

import EventDetailRoute, { generateMetadata, generateStaticParams, revalidate } from '@/app/events/[eventId]/page';

const event = { id: 5, clubName: '소리터', title: '정기공연', description: '누구나 오세요', posterImageUrl: 'https://files.duings.com/event/5.jpg' };
const params = (eventId: string) => ({ params: Promise.resolve({ eventId }) });

async function renderRoute(eventId: string) {
  const element = await EventDetailRoute(params(eventId));
  render(<QueryClientProvider client={new QueryClient()}>{element}</QueryClientProvider>);
  return screen.getByTestId('probe').textContent;
}

beforeEach(() => fetchPublicEventDetailMock.mockReset());

describe('행사 상세 라우트 — 24시간 ISR', () => {
  it('24시간마다 다시 만들고, 빌드 때 미리 만드는 경로는 없다', () => {
    expect(revalidate).toBe(86400);
    expect(generateStaticParams()).toEqual([]);
  });

  it('공개 행사는 dataUpdatedAt 0 으로 시드한다 — 연 사람은 바로 최신을 다시 받는다', async () => {
    fetchPublicEventDetailMock.mockResolvedValue({ status: 'found', data: event });
    await expect(renderRoute('5')).resolves.toBe('정기공연|0');
    await expect(generateMetadata(params('5'))).resolves.toMatchObject({ title: '정기공연 | 두잉' });
  });

  it('볼 수 없는 행사는 notFound() 대신 noindex 셸이다 — "없음" 이 하루 굳으면 다시 공개해도 안 보인다', async () => {
    fetchPublicEventDetailMock.mockResolvedValue({ status: 'notFound' });
    await expect(renderRoute('5')).resolves.toBe('no-seed');
    await expect(generateMetadata(params('5'))).resolves.toEqual({ robots: { index: false, follow: true } });
  });

  it('빌드 국면 장애면 색인 신호를 건드리지 않고, 형식이 틀린 id 는 조회하지 않는다', async () => {
    fetchPublicEventDetailMock.mockResolvedValue({ status: 'unavailable' });
    await expect(generateMetadata(params('5'))).resolves.toEqual({});

    fetchPublicEventDetailMock.mockClear();
    await expect(renderRoute('05')).resolves.toBe('no-seed');
    expect(fetchPublicEventDetailMock).not.toHaveBeenCalled();
  });
});
