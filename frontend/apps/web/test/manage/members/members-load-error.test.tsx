import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { focusManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import type { ClubMember } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider, clubQueryKeys } from '@duing/hooks';

// useMeQuery 는 인증 상태에서만 실행된다 — 로그인 상태로 고정한다(members-page.test.tsx 와 같다).
vi.mock('@duing/stores', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/stores')>()),
  useAuthStore: (selector: (state: { status: string }) => unknown) => selector({ status: 'authenticated' }),
}));

import ClubMembersPage from '@/app/manage/clubs/[clubId]/members/page';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';

const CLUB_ID = 7;
const MEMBERS_URL = `*/clubs/${CLUB_ID}/members`;
const FAILURE_MESSAGE = '부원 목록을 불러오지 못했어요.';
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

const clubMember: ClubMember = {
  memberId: 1,
  userId: 11,
  name: '홍길동',
  studentId: '20200001',
  role: 'LEADER',
  joinedAt: '2024-01-10',
  major: '컴퓨터공학과',
  grade: 'JUNIOR',
  phoneMasked: null,
  generation: 3,
  feeStatus: 'NONE',
};

const respondWith = (data: unknown) => () => HttpResponse.json({ ok: true, message: null, data });
const serverError = () => HttpResponse.json({ ok: false, message: '서버 오류', data: null }, { status: 500 });

const server = setupServer(
  http.get('*/users/me', respondWith({ id: 999, name: '관리자' })),
  http.get(
    '*/leader/clubs/me/managed',
    respondWith([
      { clubId: CLUB_ID, clubName: '두잉', logoUrl: null, myRole: 'LEADER', centralClub: false, activeRecruitmentCount: 0 },
    ]),
  ),
  http.get(`*/clubs/${CLUB_ID}`, respondWith({ useGeneration: false })),
  http.get(`*/clubs/${CLUB_ID}/join-requests`, respondWith([])),
  http.get(`*/clubs/${CLUB_ID}/leader-succession-requests/me/latest`, respondWith(null)),
);
beforeAll(() => {
  // jsdom 에는 matchMedia 가 없다 — 상세 패널이 매 렌더 부른다.
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: true,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
  server.listen({ onUnhandledRequest: 'error' });
});
afterEach(() => {
  server.resetHandlers();
  focusManager.setFocused(undefined);
});
afterAll(() => {
  server.close();
  vi.unstubAllGlobals();
});

function renderPage(
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }),
) {
  // use(params) 가 동기적으로 값을 꺼내도록 태깅한 thenable 을 넘긴다(members-page.test.tsx 와 같다).
  const paramsValue = { clubId: String(CLUB_ID) };
  const params = Object.assign(Promise.resolve(paramsValue), { status: 'fulfilled' as const, value: paramsValue });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <ClubMembersPage params={params} />
        </ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  return queryClient;
}

/** 못 받은 명단에서 나온 숫자·필터·표·내려받기가 하나도 없다. */
function expectNoListDerivedContent() {
  expect(screen.queryByText('0')).not.toBeInTheDocument();
  expect(screen.queryByText(/^결과 \d+명$/)).not.toBeInTheDocument();
  expect(screen.queryByLabelText('부원 검색')).not.toBeInTheDocument();
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  expect(screen.queryByText(/조건에 맞는 부원이 없어요/)).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: '부원 명단 내려받기' })).not.toBeInTheDocument();
}

describe('ClubMembersPage — 조회 실패', () => {
  it.each([
    ['서버 오류(500)', serverError],
    ['네트워크 오류', () => HttpResponse.error()],
  ])('첫 조회가 실패하면(%s) 0명 명단 대신 실패 안내를 그리고, 명단과 무관한 버튼은 남긴다', async (_failure, respond) => {
    server.use(http.get(MEMBERS_URL, respond));
    renderPage();

    expect(await screen.findByText(FAILURE_MESSAGE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toHaveAccessibleDescription(FAILURE_MESSAGE);
    // 안내 아이콘은 설명이 있는 자리(모집 관리)에만 둔다.
    expect(screen.getByText(FAILURE_MESSAGE).parentElement?.querySelector('svg')).toBeNull();
    expectNoListDerivedContent();
    expect(screen.getByRole('button', { name: '부원 초대' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '가입 요청' })).toBeInTheDocument();
  });

  it('다시 받는 동안 실패 안내와 잠긴 같은 버튼을 두고, 성공하면 명단을 그리고 화면 제목에 포커스를 준다', async () => {
    server.use(http.get(MEMBERS_URL, serverError));
    renderPage();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    let openGate: () => void = () => undefined;
    const gateOpened = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    server.use(
      http.get(MEMBERS_URL, async () => {
        await gateOpened;
        return respondWith([clubMember])();
      }),
    );

    await userEvent.click(retryButton);

    expect(retryButton).toHaveAccessibleName('다시 불러오는 중');
    expect(retryButton).toHaveAttribute('aria-disabled', 'true');
    expect(retryButton).toHaveFocus();
    expectNoListDerivedContent();

    openGate();

    expect(await screen.findByText('결과 1명')).toBeInTheDocument();
    expect(screen.queryByText(FAILURE_MESSAGE)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '부원 명단 내려받기' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '부원 관리' })).toHaveFocus();
  });

  it('다시 시도가 또 실패하면 버튼이 풀리고 포커스는 그 버튼에 남는다', async () => {
    server.use(http.get(MEMBERS_URL, serverError));
    renderPage();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    let openGate: () => void = () => undefined;
    const gateOpened = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    server.use(
      http.get(MEMBERS_URL, async () => {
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
    expectNoListDerivedContent();
  });

  // 재시도 대기 뒤 탭이 가려져 있으면 TanStack 이 멈춘다(fetchStatus 'paused') — 그동안 isLoading·isFetching 은 거짓이다.
  it('재시도 대기에서 멈춰 있어도(탭을 가림) 첫 조회는 로딩, 다시 시도는 잠긴 버튼으로 남는다', async () => {
    server.use(http.get(MEMBERS_URL, serverError));
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: 1, retryDelay: 0, networkMode: 'always', refetchOnWindowFocus: false } },
    });
    focusManager.setFocused(false);
    renderPage(queryClient);

    const waitForPause = () =>
      waitFor(() => {
        expect(queryClient.getQueryState(clubQueryKeys.members(CLUB_ID))?.fetchStatus).toBe('paused');
        expect(queryClient.isFetching({ predicate: (query) => query.state.fetchStatus === 'fetching' })).toBe(0);
      });

    await waitForPause();
    expect(screen.getByRole('status', { name: '부원 목록 불러오는 중' })).toBeInTheDocument();
    expectNoListDerivedContent();

    act(() => focusManager.setFocused(true));
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    act(() => focusManager.setFocused(false));
    await userEvent.click(retryButton);

    await waitForPause();
    expect(retryButton).toHaveAccessibleName('다시 불러오는 중');
    expect(retryButton).toHaveAttribute('aria-disabled', 'true');
    expect(retryButton).toHaveFocus();
    expectNoListDerivedContent();
  });

  it('받은 명단이 있으면 재조회가 실패해도 명단과 내려받기를 그대로 둔다', async () => {
    server.use(http.get(MEMBERS_URL, respondWith([clubMember])));
    const queryClient = renderPage();
    expect(await screen.findByText('결과 1명')).toBeInTheDocument();

    server.use(http.get(MEMBERS_URL, serverError));
    await act(() => queryClient.refetchQueries({ queryKey: clubQueryKeys.members(CLUB_ID) }));

    expect(queryClient.getQueryState(clubQueryKeys.members(CLUB_ID))?.status).toBe('error');
    expect(screen.getByText('결과 1명')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '부원 명단 내려받기' })).toBeInTheDocument();
    expect(screen.queryByText(FAILURE_MESSAGE)).not.toBeInTheDocument();
  });

  it('받아 보니 부원이 없으면 지금처럼 0명 명단을 그린다', async () => {
    server.use(http.get(MEMBERS_URL, respondWith([])));
    renderPage();

    expect(await screen.findByText('결과 0명')).toBeInTheDocument();
    expect(screen.getAllByText(/조건에 맞는 부원이 없어요/).length).toBeGreaterThan(0);
    expect(screen.queryByText(FAILURE_MESSAGE)).not.toBeInTheDocument();
  });
});
