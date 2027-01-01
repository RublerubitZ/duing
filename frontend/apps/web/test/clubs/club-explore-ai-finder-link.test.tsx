import { act, fireEvent, render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, useClubRecommendationSession } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';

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
const emptyPage = { content: [], page: 1, size: 20, totalElements: 0, totalPages: 0, hasNext: false };
const server = setupServer(
  http.get(`${BASE}/clubs`, () => HttpResponse.json({ ok: true, data: emptyPage, message: null })),
  http.get(`${BASE}/me/favorites/ids`, () => HttpResponse.json({ ok: true, data: { clubIds: [] }, message: null })),
);
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', 'true'));
afterEach(() => {
  vi.unstubAllEnvs();
  mockSearchParams.value = '';
  act(() => useAuthStore.setState(useAuthStore.getInitialState(), true));
});
afterAll(() => server.close());

/** 추천 화면이 받을 것. */
function HandedOver() {
  const { session } = useClubRecommendationSession();
  return <output>{JSON.stringify([session.wish, session.isWishOpen])}</output>;
}

function renderExplore(search = '') {
  mockSearchParams.value = search;
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiClientProvider client={apiClient}>
        <ClubExplorePage />
        <HandedOver />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
}

// 데스크탑과 모바일이 같은 트리에 함께 렌더된다(CSS 로만 감춘다) — 링크도 2개다.
describe('ClubExplorePage — AI 추천 링크', () => {
  it('켜져 있으면 검색창 옆과 아래에 링크가 있다', () => {
    renderExplore();

    const links = screen.getAllByRole('link', { name: 'AI로 찾기' });
    expect(links.map((link) => link.getAttribute('href'))).toEqual(['/recommend', '/recommend']);
  });

  it('검색 결과가 없으면 검색어 앞 50자를 직접 적기 칸에 채워 보낸다', async () => {
    const keyword = '가'.repeat(60);
    renderExplore(`q=${keyword}`);
    const [link] = await screen.findAllByRole('link', { name: 'AI로 찾아보기' });
    if (link === undefined) throw new Error('링크가 없다');
    expect(link).toHaveAttribute('href', '/recommend');
    link.addEventListener('click', (event) => event.preventDefault());
    fireEvent.click(link);

    expect(await screen.findByText(JSON.stringify(['가'.repeat(50), true]))).toBeInTheDocument();
  });

  it.each(['metaKey', 'ctrlKey', 'shiftKey', 'altKey'])(
    '새 탭·새 창으로 여는 누름(%s)은 이 탭의 직접 적기 칸을 채우지 않는다',
    async (modifierKey) => {
      renderExplore('q=없는동아리');
      const [link] = await screen.findAllByRole('link', { name: 'AI로 찾아보기' });
      if (link === undefined) throw new Error('링크가 없다');
      link.addEventListener('click', (event) => event.preventDefault());
      fireEvent.click(link, { [modifierKey]: true });
      // 캐시에 쓴 값은 다음 박자에 화면에 온다.
      await act(() => new Promise((resolve) => setTimeout(resolve, 20)));

      expect(screen.getByText(JSON.stringify(['', false]))).toBeInTheDocument();
    },
  );

  it('찜한 것 중에 없는 검색에는 AI 링크를 띄우지 않는다', async () => {
    act(() => useAuthStore.setState({ status: 'authenticated' }));
    renderExplore('q=없는동아리&favorite=true');

    expect(await screen.findAllByText('조건에 맞는 동아리가 없어요.')).toHaveLength(2);
    expect(screen.queryByRole('link', { name: 'AI로 찾아보기' })).not.toBeInTheDocument();
  });

  it('꺼져 있으면 두 링크 모두 없다', async () => {
    vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', '');
    renderExplore('q=없는동아리');

    expect(await screen.findAllByRole('link', { name: '동아리 등록 신청' })).toHaveLength(2);
    expect(screen.queryByRole('link', { name: /AI로/ })).not.toBeInTheDocument();
  });
});
