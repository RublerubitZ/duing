import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

vi.mock('@/app/admin/_components/home/AdminTriageTiles', () => ({ AdminTriageTiles: () => <div data-testid="tiles" /> }));
vi.mock('@/app/admin/_components/home/AdminTriageQueueCard', () => ({ AdminTriageQueueCard: () => <div data-testid="queue" /> }));
vi.mock('@/app/admin/_components/home/AdminClubSignalsCard', () => ({ AdminClubSignalsCard: () => <div data-testid="signals" /> }));
vi.mock('@/app/admin/_components/home/AdminPendingTrendCard', () => ({ AdminPendingTrendCard: () => <div data-testid="trend" /> }));
vi.mock('@/app/admin/_components/home/AdminFeeAuditCard', () => ({ AdminFeeAuditCard: () => <div data-testid="fee" /> }));
vi.mock('@/app/admin/_components/home/AdminSchoolSyncCard', () => ({ AdminSchoolSyncCard: () => <div data-testid="school" /> }));
vi.mock('@/app/admin/_components/home/AdminJobStatusCard', () => ({ AdminJobStatusCard: () => <div data-testid="jobs" /> }));

import { AdminHomeDashboard } from '@/app/admin/_components/home/AdminHomeDashboard';

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const COUNTS = {
  clubApproval: 0, facilityBooking: 0, inquiryUnanswered: 0, promotionRequest: 0, reportUnresolved: 0,
  leaderSuccession: 0, stalePendingRecruitment: 0, inactiveClubPending: 0, totalPendingCount: 0,
};
const server = setupServer(
  http.get('*/admin/pending-counts', () => json(COUNTS)),
  http.get('*/admin/recruitments', () => json([])),
  http.get('*/admin/*', () => json({ content: [], page: 0, size: 100, totalElements: 0, totalPages: 0, hasNext: false })),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderDashboard() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <AdminHomeDashboard />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return { ...view, queryClient };
}

/** 응답을 잡아 두었다가 놓는다. */
function holdResponse(path: string, respond: () => Response) {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  server.use(
    http.get(path, async () => {
      await held;
      return respond();
    }),
  );
  return () => release();
}
const isHeldBack = (testId: string) => screen.getByTestId(testId).closest('.delayed-show-inert') !== null;
const waitsForCounts = (testId: string) => screen.getByTestId(testId).closest('.delayed-show-inert[style*="animation-delay: 3s"]') !== null;

describe('AdminHomeDashboard', () => {
  it('좁은 폭에서 쌓이는 순서(DOM 순서)는 칸 → 대기열 → 추이 → 회비 감사 → 자동 작업 → 동아리 현황 → 학교 반영 대기다', () => {
    const { container } = renderDashboard();
    const order = Array.from(container.querySelectorAll('[data-testid]')).map((element) => element.getAttribute('data-testid'));
    expect(order).toEqual(['tiles', 'queue', 'trend', 'fee', 'jobs', 'signals', 'school']);
  });

  it('xl 부터 대기열 칸과 오른쪽 320px 칸으로 나뉘고 각 칸은 줄어들 수 있다', () => {
    renderDashboard();
    const queueColumn = screen.getByTestId('queue').parentElement!;
    expect(queueColumn).toHaveClass('min-w-0');
    expect(queueColumn.parentElement).toHaveClass('grid', 'xl:grid-cols-[minmax(0,1fr)_320px]');
    const signalsColumn = screen.getByTestId('signals').parentElement!;
    expect(signalsColumn).toHaveClass('min-w-0');
    expect(signalsColumn.firstElementChild).toBe(screen.getByTestId('signals'));
    expect(signalsColumn).toContainElement(screen.getByTestId('school'));
  });

  it('추이와 회비 감사는 대기열 아래에서 sm·lg 부터 나란히 서고(사이드바가 붙는 md 에서는 쌓인다), 자동 작업이 그 아래 대기열 칸에 온다', () => {
    renderDashboard();
    const queueColumn = screen.getByTestId('queue').parentElement!;
    const pair = screen.getByTestId('trend').parentElement!.parentElement!;
    expect(pair).toHaveClass('grid', 'sm:grid-cols-2', 'md:grid-cols-1', 'lg:grid-cols-2');
    expect(pair).toContainElement(screen.getByTestId('fee'));
    expect(screen.getByTestId('fee').parentElement).toHaveClass('min-w-0');
    expect(pair.parentElement).toBe(queueColumn);
    expect(screen.getByTestId('jobs').parentElement!.parentElement).toBe(queueColumn);
  });

  it('대기열을 처음 받는 동안 그 아래로 밀릴 카드만 늦춰 보이고, 받으면 바로 보인다', async () => {
    const release = holdResponse('*/admin/recruitments', () => json([]));
    renderDashboard();
    await waitFor(() => expect(isHeldBack('tiles')).toBe(false)); // 건수는 왔고 대기열만 기다린다
    expect(isHeldBack('queue')).toBe(false);
    for (const testId of ['trend', 'fee', 'jobs', 'signals', 'school']) expect(isHeldBack(testId)).toBe(true);

    release();
    await waitFor(() => expect(isHeldBack('trend')).toBe(false));
    for (const testId of ['fee', 'jobs', 'signals', 'school']) expect(isHeldBack(testId)).toBe(false);
  });

  it('건수를 처음 받는 동안 칸과 그 아래를 함께 늦춰 보인다', async () => {
    const release = holdResponse('*/admin/pending-counts', () => json(COUNTS));
    renderDashboard();
    expect(isHeldBack('tiles')).toBe(true);
    // 건수가 정하는 높이(접히는 칸·대기열 자리) 아래는 칸보다 오래 기다린다 — 칸이 먼저 보여도 카드가 밀리지 않게.
    for (const testId of ['queue', 'trend', 'signals']) expect(waitsForCounts(testId)).toBe(true);
    expect(waitsForCounts('tiles')).toBe(false);
    release();
    await waitFor(() => expect(isHeldBack('tiles')).toBe(false));
    for (const testId of ['queue', 'trend', 'signals']) expect(waitsForCounts(testId)).toBe(false);
  });

  it('건수와 목록을 받지 못해도 보이고, 다시 받는 동안 보던 카드를 감추지 않는다', async () => {
    const fail = () => HttpResponse.json({ ok: false, message: '주입한 실패', data: null }, { status: 403 });
    server.use(http.get('*/admin/pending-counts', fail), http.get('*/admin/recruitments', fail));
    const { queryClient } = renderDashboard();
    await waitFor(() => expect(isHeldBack('trend')).toBe(false));

    const releaseCounts = holdResponse('*/admin/pending-counts', () => json(COUNTS));
    const releaseRecruitments = holdResponse('*/admin/recruitments', () => json([]));
    act(() => void queryClient.refetchQueries());
    await waitFor(() => expect(queryClient.getQueryCache().getAll().filter((query) => query.state.status === 'pending')).toHaveLength(2));
    expect(isHeldBack('tiles')).toBe(false);
    expect(isHeldBack('trend')).toBe(false);
    releaseCounts();
    releaseRecruitments();
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
  });
});
