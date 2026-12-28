import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { PublicClubEventCard } from '@duing/types';

import { ClubUpcomingEvents } from '@/app/clubs/[clubId]/_components/ClubUpcomingEvents';

const event = (id: number, clubId: number, title: string, day: string): PublicClubEventCard => ({
  id, clubId, clubName: '소리터', clubLogoUrl: null, clubLogoThumbnailUrl: null, title,
  startAt: `${day}T18:00:00`, endAt: `${day}T20:00:00`, location: '소극장', posterImageUrl: 'https://files.duings.com/event/a.jpg',
});
let requestCount = 0;
let respond: () => Response;
const server = setupServer(
  http.get('*/public-events', () => {
    requestCount += 1;
    return respond();
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  requestCount = 0;
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2027-03-10T12:00:00+09:00') });
});
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
});
afterAll(() => server.close());

function renderSection() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={createApiClient({ baseUrl: 'http://localhost:8080/api/v1' })}>
        <ClubUpcomingEvents clubId={7} />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

describe('동아리 상세 — 다가오는 행사', () => {
  it('이 동아리의 끝나지 않은 공개 행사만 가까운 순으로 보인다', async () => {
    respond = () => HttpResponse.json({ ok: true, message: null, data: [
      event(3, 7, '여름 공연', '2027-06-01'),
      event(1, 7, '정기공연', '2027-03-13'),
      event(2, 8, '다른 동아리 전시', '2027-03-12'),
      event(4, 7, '지난 공연', '2027-02-01'),
    ] });
    renderSection();

    const region = await screen.findByRole('region', { name: '다가오는 행사' });
    const links = within(region).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/events/1', '/events/3']);
  });

  it('네 개여도 가까운 세 개만 보인다', async () => {
    respond = () => HttpResponse.json({ ok: true, message: null, data: [
      event(4, 7, '겨울 공연', '2027-08-01'),
      event(3, 7, '여름 공연', '2027-06-01'),
      event(1, 7, '정기공연', '2027-03-13'),
      event(2, 7, '봄 전시', '2027-04-02'),
    ] });
    renderSection();

    const region = await screen.findByRole('region', { name: '다가오는 행사' });
    const links = within(region).getAllByRole('link');
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/events/1', '/events/2', '/events/3']);
  });

  it.each([
    ['행사가 없으면', () => HttpResponse.json({ ok: true, message: null, data: [] })],
    ['조회가 실패하면', () => new HttpResponse(null, { status: 400 })],
  ])('%s 칸도 오류도 없다', async (_label, response) => {
    respond = response;
    const { container, queryClient } = renderSection();
    await waitFor(() => expect(requestCount).toBe(1));
    // 요청이 나간 순간이 아니라 응답이 화면에 반영된 뒤를 본다.
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    expect(container).toBeEmptyDOMElement();
  });
});
