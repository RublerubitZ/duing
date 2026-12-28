import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, publicEventKeys } from '@duing/hooks';
import type { PublicClubEventDetail } from '@duing/types';

const route = vi.hoisted(() => ({ eventId: '5' }));
vi.mock('next/navigation', () => ({
  useParams: () => route,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/app/_components/FavoriteToggleButton', () => ({
  FavoriteToggleButton: ({ clubId }: { clubId: number }) => <button type="button">{`찜 ${clubId}`}</button>,
}));

import { PublicEventDetailPage } from '@/app/events/[eventId]/_pages/PublicEventDetailPage';

const EVENT_URL = 'http://localhost:8080/api/v1/public-events/5';
const event: PublicClubEventDetail = {
  id: 5, clubId: 7, clubName: '소리터', clubLogoUrl: null, clubLogoThumbnailUrl: null, title: '정기공연',
  startAt: '2027-03-13T18:00:00', endAt: '2027-03-13T20:00:00', location: '학생회관 소극장',
  posterImageUrl: 'https://files.duings.com/event/5.jpg', description: '첫 줄\n둘째 줄', linkUrl: 'https://forms.gle/abc',
};
const envelope = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const server = setupServer(http.get(EVENT_URL, () => envelope(event)));

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  route.eventId = '5';
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-10T12:00:00+09:00') });
});
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
});
afterAll(() => server.close());

function renderPage(seed?: PublicClubEventDetail) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  if (seed) queryClient.setQueryData(publicEventKeys.detail(5), seed, { updatedAt: 0 });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={createApiClient({ baseUrl: 'http://localhost:8080/api/v1' })}>
        <PublicEventDetailPage />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

describe('행사 상세', () => {
  it('제목·일시·장소·설명·신청 링크와 동아리로 가는 길을 보인다', async () => {
    renderPage();

    expect(await screen.findByRole('heading', { level: 1, name: '정기공연' })).toBeInTheDocument();
    expect(screen.getByText('D-3')).toBeInTheDocument();
    expect(screen.getByText('3.13(토) 18:00–20:00')).toBeInTheDocument();
    expect(screen.getByText('학생회관 소극장')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '신청·예매하러 가기' })).toHaveAttribute('href', 'https://forms.gle/abc');
    expect(screen.getByRole('link', { name: '동아리 보기' })).toHaveAttribute('href', '/clubs/7');
    expect(screen.getByRole('button', { name: '찜 7' })).toBeInTheDocument();
  });

  it('포스터를 누르면 크게 본다', async () => {
    renderPage();
    await userEvent.click(await screen.findByRole('button', { name: '정기공연 포스터 크게 보기' }));
    expect(await screen.findByRole('dialog', { name: '이미지 크게 보기' })).toBeInTheDocument();
  });

  it.each(['', 'javascript:alert(1)'])('신청 링크가 없거나 웹 주소가 아니면(%s) 버튼을 그리지 않는다', async (linkUrl) => {
    server.use(http.get(EVENT_URL, () => envelope({ ...event, linkUrl: linkUrl || null })));
    renderPage();
    await screen.findByRole('heading', { level: 1, name: '정기공연' });
    expect(screen.queryByRole('link', { name: '신청·예매하러 가기' })).not.toBeInTheDocument();
  });

  it('끝난 행사에는 신청 버튼을 그리지 않는다', async () => {
    server.use(http.get(EVENT_URL, () => envelope({ ...event, startAt: '2027-03-09T18:00:00', endAt: '2027-03-09T20:00:00' })));
    renderPage();

    expect(await screen.findByText('종료')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '신청·예매하러 가기' })).not.toBeInTheDocument();
  });

  it('서버 HTML 에 내용이 있어도 공개가 꺼졌으면(404) 볼 수 없음으로 바뀐다', async () => {
    server.use(http.get(EVENT_URL, () => new HttpResponse(null, { status: 404 })));
    renderPage(event);

    expect(await screen.findByRole('heading', { level: 1, name: '이 행사는 지금 볼 수 없어요' })).toBeInTheDocument();
    expect(screen.queryByText('학생회관 소극장')).not.toBeInTheDocument();
  });

  it('일시 장애면 이미 그린 내용을 지우지 않는다', async () => {
    // 429 는 재시도하지 않아 바로 오류 상태가 된다 — 오류가 된 뒤에 보아야 내용이 남는지 확인한 것이다.
    server.use(http.get(EVENT_URL, () => new HttpResponse(null, { status: 429 })));
    const queryClient = renderPage(event);

    await vi.waitFor(() => expect(queryClient.getQueryState(publicEventKeys.detail(5))?.status).toBe('error'));
    expect(screen.getByRole('heading', { level: 1, name: '정기공연' })).toBeInTheDocument();
  });

  it('형식이 틀린 주소는 조회하지 않고 볼 수 없음이다', () => {
    route.eventId = 'abc';
    renderPage();
    expect(screen.getByRole('heading', { level: 1, name: '이 행사는 지금 볼 수 없어요' })).toBeInTheDocument();
  });
});
