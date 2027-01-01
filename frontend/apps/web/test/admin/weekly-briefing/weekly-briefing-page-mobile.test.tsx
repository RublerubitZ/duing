import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { AdminWeeklyBriefingPage } from '@/app/admin/weekly-briefing/_pages/AdminWeeklyBriefingPage';

import { NOW_ISO, OCTOBER_19, OCTOBER_26 } from './weeklyBriefing.data';

let currentSearch = '';
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn(), back: vi.fn(), forward: vi.fn(), prefetch: vi.fn() }),
  useSearchParams: () => new URLSearchParams(currentSearch),
  useParams: () => ({}),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/**
 * 주간 브리핑의 모바일(768px 미만) 모양 — 두 구역 가운데 하나만 보고, 주는 기간 양옆 화살표로 넘긴다.
 * A4 폭도 768px 보다 좁아 모바일 클래스가 인쇄에 걸리면 종이에서 구역이 빠진다. jsdom 은 CSS 를 그리지 않아 클래스로 고정한다.
 */
const SCREEN_ONLY = 'max-md:[@media_screen]:';
const HIDDEN_ON_SCREEN = `${SCREEN_ONLY}hidden`;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

const server = setupServer(
  http.get('*/admin/weekly-briefing', ({ request }) =>
    json(new URL(request.url).searchParams.get('weekStart') === '2026-10-26' ? OCTOBER_26 : OCTOBER_19),
  ),
  http.get('*/admin/weekly-briefing/facility-heatmap', () =>
    json({ facilities: [{ facilityId: 1, roomName: '학생회관 강당', sortOrder: 1, occupiedSlotCounts: [0, 2, 0, 0, 0, 0, 0] }], currentMonthCrawledAt: '2026-11-05T03:00:00Z' }),
  ),
  http.get('*/admin/weekly-briefing/closing-recruitments', () =>
    json({
      weekStart: '2026-11-02',
      recruitments: [
        { recruitmentId: 71, clubId: 11, clubName: '새벽별', title: '가을 모집', endDate: '2026-11-06', status: 'OPEN', displayStatus: 'OPEN', applicationMode: 'SELF', undecidedApplicationCount: 3 },
      ],
    }),
  ),
  http.get('*/global-events', () => json([])),
  http.get('*/admin/facility-bookings/summary', () =>
    json({
      pendingCount: 0, todaySubmittedCount: 0, oldestPendingWaitingDays: 0, approvedWaitingCount: 2, oldestApprovedWaitingDays: 9,
      conflictCount: 0, conflictSuspectedCount: 0, confirmedThisMonthCount: 0,
    }),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(NOW_ISO) });
  currentSearch = 'week=2026-10-26';
});
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());

const renderPage = async () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <AdminWeeklyBriefingPage />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  // 인쇄 버튼은 두 구역을 다 받은 뒤에 켜진다.
  await screen.findByRole('button', { name: '인쇄' });
};
const sectionSwitch = () => within(screen.getByRole('group', { name: '볼 구역' }));
const reviewSection = () => screen.getByRole('region', { name: '한 주 돌아보기' });
const thisWeekSection = () => screen.getByRole('region', { name: '이번 주 챙길 것' });

describe('AdminWeeklyBriefingPage — 모바일', () => {
  it('두 구역은 늘 그려 두고 고르지 않은 쪽만 화면에서 감춘다', async () => {
    const user = userEvent.setup();
    await renderPage();

    expect(sectionSwitch().getByRole('button', { name: '한 주 돌아보기' })).toHaveAttribute('aria-pressed', 'true');
    expect(reviewSection().parentElement).not.toHaveClass(HIDDEN_ON_SCREEN);
    expect(thisWeekSection().parentElement).toHaveClass(HIDDEN_ON_SCREEN);

    await user.click(sectionSwitch().getByRole('button', { name: '이번 주 챙길 것' }));
    expect(sectionSwitch().getByRole('button', { name: '이번 주 챙길 것' })).toHaveAttribute('aria-pressed', 'true');
    expect(sectionSwitch().getByRole('button', { name: '한 주 돌아보기' })).toHaveAttribute('aria-pressed', 'false');
    expect(reviewSection().parentElement).toHaveClass(HIDDEN_ON_SCREEN);
    expect(thisWeekSection().parentElement).not.toHaveClass(HIDDEN_ON_SCREEN);
  });

  it('구역 고르기는 데스크탑·인쇄에 없고, 바로가기 줄은 모바일 화면에서만 감춘다', async () => {
    await renderPage();
    expect(screen.getByRole('group', { name: '볼 구역' })).toHaveClass('no-print', 'hidden', `${SCREEN_ONLY}grid`);
    expect(screen.getByRole('navigation', { name: '바로가기' })).toHaveClass('no-print', 'flex', HIDDEN_ON_SCREEN);
  });

  it('모바일 클래스는 모두 화면에만 걸린다 — 인쇄물은 데스크탑과 같은 모양이다', async () => {
    await renderPage();
    await screen.findByText('가장 오래 기다림 D+9'); // 홈과 함께 쓰는 학교 반영 카드까지 그려진 뒤에 본다
    const mobileClasses = [...document.querySelectorAll('main, main *')].flatMap((element) =>
      [...element.classList].filter((className) => className.startsWith('max-md:')),
    );
    expect(mobileClasses).toContain(HIDDEN_ON_SCREEN);
    // 머리글의 sr-only 만 예외다 — 그 머리글은 통째로 인쇄에서 빠진다(print:hidden).
    expect(new Set(mobileClasses.filter((className) => !className.startsWith(SCREEN_ONLY)))).toEqual(new Set(['max-md:sr-only']));
  });

  it('주 넘기기는 글자를 감춘 44px 화살표이고 접근 이름과 끝 주 안내는 그대로다', async () => {
    await renderPage();
    const previousButton = screen.getByRole('button', { name: '이전 주 보기, 10월 19일 – 25일' });
    const nextButton = screen.getByRole('button', { name: '다음 주 보기, 11월 2일 – 8일' });
    [previousButton, nextButton].forEach((button) => expect(button).toHaveClass('min-h-11', `${SCREEN_ONLY}w-11`));
    expect(within(previousButton).getByText('이전 주')).toHaveClass(HIDDEN_ON_SCREEN);
    expect(within(nextButton).getByText('다음 주')).toHaveClass(HIDDEN_ON_SCREEN);
    expect(nextButton).toHaveAccessibleDescription('이번 주는 11월 9일(월)부터 볼 수 있어요');
  });

  it('인쇄 버튼은 하나뿐이고 모바일 화면에서만 맨 아래로 간다', async () => {
    await renderPage();
    const printHeader = screen.getByRole('button', { name: '인쇄' }).closest('header');
    expect(printHeader).toHaveClass(`${SCREEN_ONLY}order-last`);
    expect(screen.getByRole('main')).toHaveClass(`${SCREEN_ONLY}flex`, `${SCREEN_ONLY}flex-col`);
  });

  it('감춰 둔 첫 구역을 그린 뒤에 "지난주로 돌아가기"의 초점을 제목으로 옮긴다', async () => {
    const user = userEvent.setup();
    currentSearch = 'week=2026-10-19';
    await renderPage();
    await user.click(sectionSwitch().getByRole('button', { name: '이번 주 챙길 것' }));

    const reviewHeading = screen.getByRole('heading', { level: 2, name: '한 주 돌아보기' });
    let isHiddenAtFocus: boolean | undefined;
    reviewHeading.addEventListener('focus', () => {
      isHiddenAtFocus = reviewSection().parentElement?.classList.contains(HIDDEN_ON_SCREEN);
    });
    await user.click(screen.getByRole('button', { name: '지난주로 돌아가기' }));

    expect(reviewHeading).toHaveFocus();
    expect(isHiddenAtFocus).toBe(false);
    expect(sectionSwitch().getByRole('button', { name: '한 주 돌아보기' })).toHaveAttribute('aria-pressed', 'true');
  });
});
