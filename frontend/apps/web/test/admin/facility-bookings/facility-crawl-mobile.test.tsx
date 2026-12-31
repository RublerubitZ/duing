import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import type { AdminCrawlReservationGroup } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { FacilityCrawlTab } from '@/app/admin/facility-bookings/_tabs/FacilityCrawlTab';

/** 크롤 예약의 모바일(768px 미만) 모양 — 카드 안 줄은 날짜·시간이 먼저다. 데스크탑은 facility-crawl-tab.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

const basicTime = (reservationId: number, reservationDate: string) => ({
  reservationId, facilityId: 10, facilityName: '공연장', organizationName: '고정관념', reservationDate,
  startTime: '10:00', endTime: '17:00', classification: 'BASIC_SECURED_TIME' as const, matchedClubId: 7,
  matchedClubName: '고정관념', crawledAt: '2026-12-27T05:00:00Z',
});
const CLUB_GROUP: AdminCrawlReservationGroup = {
  groupType: 'CLUB', clubId: 7, facilitySecuredTimeTarget: true, title: '고정관념',
  reservations: [basicTime(1, '2026-12-28'), basicTime(2, '2026-12-29')],
};
const FACILITY_GROUP: AdminCrawlReservationGroup = {
  groupType: 'FACILITY', facilityId: 10, title: '공연장',
  reservations: [
    {
      reservationId: 3, facilityId: 10, facilityName: '공연장', organizationName: '학생생활상담센터',
      reservationDate: '2026-12-28', startTime: '17:00', endTime: '19:00', classification: 'CRAWLED_RESERVATION',
      crawledAt: '2026-12-27T05:00:00Z',
    },
  ],
};

let requestedParams: URLSearchParams[] = [];
const server = setupServer(
  http.get('*/admin/facility-crawl/reservations', ({ request }) => {
    const params = new URL(request.url).searchParams;
    requestedParams.push(params);
    const content = [params.get('groupBy') === 'CLUB' ? CLUB_GROUP : FACILITY_GROUP];
    return HttpResponse.json({
      ok: true, message: null, data: { content, page: 0, size: 10, totalElements: 1, totalPages: 1, hasNext: false },
    });
  }),
  http.get('*/facilities', () =>
    HttpResponse.json({ ok: true, message: null, data: [{ id: 10, roomName: '공연장', location: null }] }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00+09:00') });
  requestedParams = [];
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false, media: query, addEventListener: vi.fn(), removeEventListener: vi.fn(),
  }));
});
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const renderTab = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <FacilityCrawlTab />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
};
/** 카드 안 첫 줄(맥락)의 문단들 — 위에서 아래 순서. */
const firstLineTexts = (title: string) => {
  const line = within(screen.getByText(title, { selector: 'p' }).closest('li') ?? document.body).getAllByRole('listitem')[0];
  return [...(line?.querySelectorAll('p') ?? [])].map((paragraph) => paragraph.textContent);
};

describe('크롤 예약 — 모바일', () => {
  it('카드 안 줄은 날짜·시간을 먼저 적고 시설·분류·연속·마지막 변경을 그 아래에 둔다', async () => {
    renderTab();
    await screen.findByText('고정관념', { selector: 'p' });

    expect(firstLineTexts('고정관념')).toEqual([
      '12/28~12/29 · 10:00~17:00',
      '공연장 · 기본 확보 시간 · 2건 연속',
      '마지막 변경 12/27 14:00',
    ]);
    expect(screen.getByText('매칭 동아리')).toBeInTheDocument();
    expect(screen.getByText('기본 확보 대상')).toBeInTheDocument();
  });

  it('시설별로 바꾸면 줄마다 단체를 함께 적고, 한 건이면 연속을 적지 않는다', async () => {
    renderTab();
    await screen.findByText('고정관념', { selector: 'p' });
    fireEvent.click(screen.getByRole('button', { name: '시설별' }));

    await waitFor(() => expect(requestedParams.at(-1)?.get('groupBy')).toBe('FACILITY'));
    await screen.findByText('공연장', { selector: 'p' });
    expect(firstLineTexts('공연장')).toEqual([
      '12/28 · 17:00~19:00',
      '공연장 · 학생생활상담센터 · 크롤 예약',
      '마지막 변경 12/27 14:00',
    ]);
  });
});
