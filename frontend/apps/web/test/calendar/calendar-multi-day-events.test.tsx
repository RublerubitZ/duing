import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/calendar',
  useSearchParams: () => new URLSearchParams(),
  useSelectedLayoutSegment: () => null,
}));
// jsdom 에는 ResizeObserver 가 없다 — 캘린더 카드 높이 관측만 무력화한다.
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);

import { CalendarPage } from '@/app/calendar/_pages/CalendarPage';
import { spanDays } from '@/app/calendar/_lib/monthRange';

const BASE = 'http://localhost:8080/api/v1';
const fair = { id: 1, title: '박람회', startAt: '2026-02-10T10:00:00', endAt: '2026-02-12T18:00:00', location: 'A', category: 'FAIR' };
const exhibition = {
  id: 2, clubId: 7, clubName: '소리터', clubLogoUrl: null, clubLogoThumbnailUrl: null, title: '봄 전시',
  startAt: '2026-02-26T10:00:00', endAt: '2026-03-20T18:00:00', location: '소극장', posterImageUrl: 'https://files.duings.com/event/a.jpg',
};
/** 서버처럼 조회 기간과 겹치는 일정만 준다. */
const overlapping = <T extends { startAt: string; endAt: string }>(items: T[]) =>
  ({ request }: { request: Request }) => {
    const params = new URL(request.url).searchParams;
    const from = params.get('from') ?? '';
    const to = params.get('to') ?? '';
    const data = items.filter((item) => item.startAt.slice(0, 10) <= to && item.endAt.slice(0, 10) >= from);
    return HttpResponse.json({ ok: true, data, message: null });
  };
const server = setupServer(
  http.get(`${BASE}/global-events`, overlapping([fair])),
  http.get(`${BASE}/recruitments`, () => HttpResponse.json({ ok: true, data: [], message: null })),
  http.get(`${BASE}/public-events`, overlapping([exhibition])),
);
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: () => undefined,
      removeListener: () => undefined,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      dispatchEvent: () => false,
    }),
  });
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-02-01T12:00:00+09:00') });
});
afterEach(() => {
  vi.useRealTimers();
  server.resetHandlers();
  act(() => useAuthStore.setState(useAuthStore.getInitialState(), true));
});
afterAll(() => server.close());

function renderCalendar(renderedTodayIso = '2026-02-01') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const { container } = render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <CalendarPage renderedTodayIso={renderedTodayIso} />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  const chips = (title: string) => container.querySelectorAll(`.cal-chip[title="${title}"]`);
  return { container, chips };
}

describe('캘린더 — 여러 날 일정', () => {
  it('열리는 날마다 칸에 나오고(다음 달 칸까지), 건수는 일정 수로 센다', async () => {
    const { container, chips } = renderCalendar();

    // 2026년 2월 격자는 2/1 ~ 3/14 다 — 전시는 2/26 부터 마지막 칸까지 17칸.
    await waitFor(() => expect(chips('봄 전시')).toHaveLength(17));
    await waitFor(() => expect(chips('박람회')).toHaveLength(3));

    // 같은 이름의 필터 칩이 있어 건수 줄 안에서만 찾는다.
    const statsRow = container.querySelector<HTMLElement>('.cal-stats');
    if (!statsRow) throw new Error('건수 줄이 없다');
    const count = (label: string) => within(statsRow).getByText(label).nextElementSibling?.textContent;
    expect(count('이번 달 전체 일정')).toBe('2건');
    expect(count('행사·일정')).toBe('1건');
    expect(count('동아리 일정')).toBe('1건');
  });

  it.each([
    ['총동연 행사', '박람회', 1, '2.10(화) ~ 2.12(목) · 10:00–18:00'],
    ['동아리 행사', '봄 전시', 1, '2.26(목) ~ 3.20(금) · 10:00–18:00'],
  ])('%s — 둘째 날 칸에서 열어도 날짜 패널과 상세 창에 전체 기간이 나온다', async (_label, title, dayIndex, period) => {
    const { chips } = renderCalendar();
    await waitFor(() => expect(chips(title).length).toBeGreaterThan(dayIndex));
    await userEvent.click(chips(title)[dayIndex]!);

    const row = within(screen.getByRole('dialog', { name: '선택한 날짜 일정' })).getByRole('button', { name: new RegExp(title) });
    expect(within(row).getByText(period)).toBeInTheDocument();
    await userEvent.click(row);
    expect(within(await screen.findByRole('dialog', { name: title })).getByText(period)).toBeInTheDocument();
  });

  it('하루짜리 일정은 패널에 시각만, 상세 창에 날짜와 시각이 나온다', async () => {
    server.use(http.get(`${BASE}/global-events`, overlapping([{ ...fair, title: '특강', endAt: '2026-02-10T18:00:00' }])));
    const { chips } = renderCalendar();
    await waitFor(() => expect(chips('특강')).toHaveLength(1));
    await userEvent.click(chips('특강')[0]!);

    const row = within(screen.getByRole('dialog', { name: '선택한 날짜 일정' })).getByRole('button', { name: /특강/ });
    expect(within(row).getByText('10:00–18:00')).toBeInTheDocument();
    await userEvent.click(row);
    expect(within(await screen.findByRole('dialog', { name: '특강' })).getByText('2026-02-10 · 10:00–18:00')).toBeInTheDocument();
  });

  it("오늘 이미 이어지고 있는 일정은 '다가오는 일정' 에 전체 기간이 나온다", async () => {
    vi.setSystemTime(new Date('2026-02-11T12:00:00+09:00'));
    const { container } = renderCalendar('2026-02-11');

    const card = await waitFor(() => {
      const found = [...container.querySelectorAll<HTMLElement>('.cal-upcoming article')].find((article) => within(article).queryByText('박람회'));
      if (!found) throw new Error('박람회 카드가 없다');
      return found;
    });
    expect(within(card).getByText('2.10(화) ~ 2.12(목) · 10:00–18:00')).toBeInTheDocument();
    expect(within(card).queryByText('10:00–18:00')).not.toBeInTheDocument();
  });
});

describe('spanDays', () => {
  it.each([
    ['같은 날', '2026-08-10T18:00:00', '2026-08-10T20:00:00', 1],
    ['다음 날 00:00 에 끝나면 그 날은 세지 않는다', '2026-08-10T18:00:00', '2026-08-11T00:00:00', 1],
    ['다음 날 00:30 에 끝나면 이틀', '2026-08-10T18:00:00', '2026-08-11T00:30:00', 2],
    ['사흘째 00:00 에 끝나면 이틀', '2026-08-10T00:00:00', '2026-08-12T00:00:00', 2],
    ['시작과 종료가 같은 00:00 이어도 하루', '2026-08-10T00:00:00', '2026-08-10T00:00:00', 1],
  ])('%s', (_label, startAt, endAt, days) => {
    expect(spanDays(startAt, endAt)).toBe(days);
  });
});
