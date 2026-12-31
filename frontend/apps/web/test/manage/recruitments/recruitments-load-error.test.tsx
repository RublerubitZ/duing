import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubQueryKeys } from '@duing/hooks';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

import RecruitmentsPage from '@/app/manage/clubs/[clubId]/recruitments/page';

const CLUB_ID = 1;
const RECRUITMENTS_URL = `*/clubs/${CLUB_ID}/recruitments`;
const FAILURE_MESSAGE = '모집을 불러오지 못했어요';
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

const closedRecruitment = {
  id: 9, clubId: CLUB_ID, clubName: '두잉', title: '9기 신입 모집',
  startDate: '2025-09-10', endDate: '2025-09-24', capacity: 18,
  status: 'CLOSED', displayStatus: 'CLOSED', effectivelyOpen: false,
  applicationMode: 'SELF', externalFormUrl: null, useInterview: false, targetRole: 'MEMBER',
};

const recruitmentList = (recruitmentRows: unknown[]) => () =>
  HttpResponse.json({ ok: true, message: null, data: recruitmentRows });
const serverError = () => HttpResponse.json({ ok: false, message: '서버 오류', data: null }, { status: 500 });

const server = setupServer(
  http.get(`*/leader/clubs/${CLUB_ID}/recruitments/closed-via`, recruitmentList([])),
  http.get('*/leader/recruitments/9/stats/summary', () =>
    HttpResponse.json({
      ok: true,
      message: null,
      data: { total: 41, submitted: 0, onHold: 0, interviewPending: 0, accepted: 18, rejected: 0, capacity: 18, ratio: 0 },
    }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  focusManager.setFocused(undefined);
});
afterAll(() => server.close());

function renderPage(
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }),
) {
  // use(params) 가 동기적으로 값을 꺼내도록 태깅한 thenable 을 넘긴다(recruitment-list-page.test.tsx 와 같다).
  const paramsValue = { clubId: String(CLUB_ID) };
  const params = Object.assign(Promise.resolve(paramsValue), { status: 'fulfilled' as const, value: paramsValue });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <RecruitmentsPage params={params} />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  return queryClient;
}

/** 목록이 없다고 말하거나 새 모집을 권하는 것이 하나도 없다 — 등록하면 기존 모집이 자동 마감된다. */
function expectNoEmptyGuideOrCreateLink() {
  expect(screen.queryByText('진행 중인 모집이 없어요')).not.toBeInTheDocument();
  expect(screen.queryByText('아직 마감된 모집이 없어요.')).not.toBeInTheDocument();
  expect(screen.queryByText('지난 모집')).not.toBeInTheDocument();
  expect(screen.queryByRole('link', { name: /새 모집 만들기/ })).not.toBeInTheDocument();
}

describe('RecruitmentsPage — 조회 실패', () => {
  it.each([
    ['서버 오류(500)', serverError],
    ['네트워크 오류', () => HttpResponse.error()],
  ])('첫 조회가 실패하면(%s) 빈 안내·새 모집 버튼 대신 실패 안내를 그린다', async (_failure, respond) => {
    server.use(http.get(RECRUITMENTS_URL, respond));
    renderPage();

    expect(await screen.findByText(FAILURE_MESSAGE)).toBeInTheDocument();
    expect(
      screen.getByText('인터넷 연결을 확인하고 다시 시도해 주세요. 진행 중인 모집은 그대로 있습니다.'),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toHaveAccessibleDescription(FAILURE_MESSAGE);
    expect(screen.getByText(FAILURE_MESSAGE).parentElement?.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expectNoEmptyGuideOrCreateLink();
  });

  it('다시 받는 동안 실패 안내와 잠긴 같은 버튼을 두고, 성공하면 목록을 그리고 화면 제목에 포커스를 준다', async () => {
    server.use(http.get(RECRUITMENTS_URL, serverError));
    renderPage();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    let openGate: () => void = () => undefined;
    const gateOpened = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    server.use(
      http.get(RECRUITMENTS_URL, async () => {
        await gateOpened;
        return recruitmentList([closedRecruitment])();
      }),
    );

    await userEvent.click(retryButton);

    expect(retryButton).toHaveAccessibleName('다시 불러오는 중');
    expect(retryButton).toHaveAttribute('aria-disabled', 'true');
    expect(retryButton).toHaveFocus();
    expect(screen.queryByRole('status', { name: '모집 목록 불러오는 중' })).not.toBeInTheDocument();
    expectNoEmptyGuideOrCreateLink();

    openGate();

    expect((await screen.findAllByText('9기 신입 모집')).length).toBeGreaterThan(0);
    expect(screen.queryByText(FAILURE_MESSAGE)).not.toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /새 모집 만들기/ })).toHaveLength(2);
    expect(screen.getByRole('heading', { level: 1, name: '모집 관리' })).toHaveFocus();
  });

  it('다시 시도가 또 실패하면 버튼이 풀리고 포커스는 그 버튼에 남는다', async () => {
    server.use(http.get(RECRUITMENTS_URL, serverError));
    renderPage();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    let openGate: () => void = () => undefined;
    const gateOpened = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    server.use(
      http.get(RECRUITMENTS_URL, async () => {
        await gateOpened;
        return serverError();
      }),
    );

    await userEvent.click(retryButton);
    expect(retryButton).toHaveAttribute('aria-disabled', 'true');

    openGate();

    await waitFor(() => expect(retryButton).toHaveAccessibleName('다시 시도'));
    expect(retryButton).not.toHaveAttribute('aria-disabled');
    expect(retryButton).toHaveFocus();
    expect(screen.getByText(FAILURE_MESSAGE)).toBeInTheDocument();
    expectNoEmptyGuideOrCreateLink();
  });

  // 재시도 대기 뒤 탭이 가려져 있으면 TanStack 이 멈춘다(fetchStatus 'paused') — 그동안 isLoading·isFetching 은 거짓이다.
  it('재시도 대기에서 멈춰 있어도(탭을 가림) 첫 조회는 로딩, 다시 시도는 잠긴 버튼으로 남는다', async () => {
    server.use(http.get(RECRUITMENTS_URL, serverError));
    focusManager.setFocused(false);
    const queryClient = renderPage(
      new QueryClient({
        defaultOptions: { queries: { retry: 1, retryDelay: 0, networkMode: 'always', refetchOnWindowFocus: false } },
      }),
    );
    const waitForPause = () =>
      waitFor(() =>
        expect(queryClient.getQueryState(clubQueryKeys.recruitments(CLUB_ID))?.fetchStatus).toBe('paused'),
      );

    await waitForPause();
    expect(screen.getByRole('status', { name: '모집 목록 불러오는 중' })).toBeInTheDocument();
    expectNoEmptyGuideOrCreateLink();

    act(() => focusManager.setFocused(true));
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    act(() => focusManager.setFocused(false));
    await userEvent.click(retryButton);

    await waitForPause();
    expect(retryButton).toHaveAccessibleName('다시 불러오는 중');
    expect(retryButton).toBeInTheDocument();
    expectNoEmptyGuideOrCreateLink();
  });

  it('받은 목록이 있으면 재조회가 실패해도 목록과 새 모집 버튼을 그대로 둔다', async () => {
    server.use(http.get(RECRUITMENTS_URL, recruitmentList([closedRecruitment])));
    const queryClient = renderPage();
    expect((await screen.findAllByText('9기 신입 모집')).length).toBeGreaterThan(0);

    server.use(http.get(RECRUITMENTS_URL, serverError));
    await act(() => queryClient.refetchQueries({ queryKey: clubQueryKeys.recruitments(CLUB_ID), exact: true }));

    expect(queryClient.getQueryState(clubQueryKeys.recruitments(CLUB_ID))?.status).toBe('error');
    expect(screen.getAllByText('9기 신입 모집').length).toBeGreaterThan(0);
    expect(screen.getAllByRole('link', { name: /새 모집 만들기/ })).toHaveLength(2);
    expect(screen.queryByText(FAILURE_MESSAGE)).not.toBeInTheDocument();
  });

  it('받아 보니 모집이 하나도 없으면 지금처럼 빈 안내와 새 모집 버튼을 그린다', async () => {
    server.use(http.get(RECRUITMENTS_URL, recruitmentList([])));
    renderPage();

    expect(await screen.findByText('진행 중인 모집이 없어요')).toBeInTheDocument();
    expect(screen.getByText('아직 마감된 모집이 없어요.')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /새 모집 만들기/ })).toHaveLength(2);
    expect(screen.queryByText(FAILURE_MESSAGE)).not.toBeInTheDocument();
  });
});
