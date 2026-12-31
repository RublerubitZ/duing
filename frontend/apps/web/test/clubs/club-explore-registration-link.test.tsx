import { act, render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';
import type { ClubSummary, PageResponse } from '@duing/types';

const mockSearchParams = { value: '' };
vi.mock('next/navigation', () => ({
  // 목록 가드(useRoutePathname)가 탐색 주소에서만 live 쿼리를 받는다.
  usePathname: () => '/clubs',
  useSelectedLayoutSegment: () => null,
  useSearchParams: () => new URLSearchParams(mockSearchParams.value),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

import { ClubExplorePage } from '@/app/clubs/_pages/ClubExplorePage';

const BASE = 'http://localhost:8080/api/v1';
const emptyPage: PageResponse<ClubSummary> = {
  content: [],
  page: 1,
  size: 20,
  totalElements: 0,
  totalPages: 0,
  hasNext: false,
};
const server = setupServer(
  http.get(`${BASE}/clubs`, () => HttpResponse.json({ ok: true, data: emptyPage, message: null })),
);
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  mockSearchParams.value = '';
  act(() => useAuthStore.setState(useAuthStore.getInitialState(), true));
});
afterAll(() => server.close());

function renderExplore() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={apiClient}>{children}</ApiClientProvider>
      </QueryClientProvider>
    );
  }
  const view = render(
    <Wrapper>
      <ClubExplorePage />
    </Wrapper>,
  );
  /** 주소의 검색 조건이 바뀐 것처럼 같은 화면을 다시 그린다. */
  const rerenderWithSearch = (search: string) => {
    mockSearchParams.value = search;
    view.rerender(
      <Wrapper>
        <ClubExplorePage />
      </Wrapper>,
    );
  };
  return { ...view, rerenderWithSearch };
}

// 데스크탑 그리드·모바일 리스트가 같은 트리에 함께 렌더된다(CSS 로만 감춘다) — 빈 상태도 2개다.
describe('ClubExplorePage — 검색 결과 0건의 동아리 등록 신청 링크', () => {
  it('검색어로 0건이면 PC·모바일 빈 상태 모두에 등록 신청 링크를 붙인다', async () => {
    mockSearchParams.value = 'q=없는동아리';
    renderExplore();

    const links = await screen.findAllByRole('link', { name: '동아리 등록 신청' });
    expect(links).toHaveLength(2);
    for (const link of links) expect(link).toHaveAttribute('href', '/me/club-registration');
    expect(screen.getAllByText('찾는 동아리가 없나요?')).toHaveLength(2);
    expect(screen.getAllByText('조건에 맞는 동아리가 없어요.')).toHaveLength(2);
  });

  it('검색어 없이 필터만으로 0건이면 링크 없이 기존 문구만 보인다', async () => {
    mockSearchParams.value = 'recruitment=available';
    renderExplore();

    expect(await screen.findAllByText('조건에 맞는 동아리가 없어요.')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: '동아리 등록 신청' })).not.toBeInTheDocument();
  });

  it('공백뿐인 검색어는 검색어가 없는 것으로 본다', async () => {
    mockSearchParams.value = 'q=%20%20';
    renderExplore();

    expect(await screen.findAllByText('조건에 맞는 동아리가 없어요.')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: '동아리 등록 신청' })).not.toBeInTheDocument();
  });

  // keepPreviousData — 새 검색어의 결과를 받는 동안 이전 0건 목록이 남는다. 결과가 있을 검색어에 링크가 깜빡이면 안 된다.
  it('다른 검색어로 바꿔 결과를 받는 동안에는 링크를 숨기고, 새 결과도 0건이면 다시 보인다', async () => {
    let releaseSecondSearch: () => void = () => {};
    const secondSearchArrived = new Promise<void>((resolve) => {
      releaseSecondSearch = resolve;
    });
    server.use(
      http.get(`${BASE}/clubs`, async ({ request }) => {
        if (new URL(request.url).searchParams.get('keyword') === '두번째') await secondSearchArrived;
        return HttpResponse.json({ ok: true, data: emptyPage, message: null });
      }),
    );
    mockSearchParams.value = 'q=없는동아리';
    const { rerenderWithSearch } = renderExplore();
    expect(await screen.findAllByRole('link', { name: '동아리 등록 신청' })).toHaveLength(2);

    rerenderWithSearch('q=두번째');
    expect(screen.queryByRole('link', { name: '동아리 등록 신청' })).not.toBeInTheDocument();

    releaseSecondSearch();
    expect(await screen.findAllByRole('link', { name: '동아리 등록 신청' })).toHaveLength(2);
  });

  // 찜 필터 안의 검색 0건은 '찜한 것 중에 없다'는 뜻이지 '두잉에 없는 동아리'가 아니다.
  it('찜 필터를 켠 채 검색해 0건이면 등록 신청 링크를 띄우지 않는다', async () => {
    server.use(
      http.get(`${BASE}/me/favorites/ids`, () => HttpResponse.json({ ok: true, data: { clubIds: [] }, message: null })),
    );
    act(() => useAuthStore.setState({ status: 'authenticated' }));
    mockSearchParams.value = 'q=없는동아리&favorite=true';
    renderExplore();

    expect(await screen.findAllByText('조건에 맞는 동아리가 없어요.')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: '동아리 등록 신청' })).not.toBeInTheDocument();
  });
});
