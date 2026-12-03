import { render, screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { ClubSummary, PageResponse } from '@duing/types';

/**
 * 탐색 화면 모바일 목록의 인피드 광고 — 다섯째 행 뒤 한 자리, 모바일 목록이 실제로 보이는 폭에서만, 행이 다섯 개 넘게 있을 때만.
 * 데스크탑·모바일 두 트리가 다 그려지므로(CSS 가 가른다) 광고 단위 마운트는 폭 판정(matchMedia)으로 가른다.
 */
vi.mock('next/navigation', () => ({
  usePathname: () => '/clubs',
  useSelectedLayoutSegment: () => null,
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));
vi.mock('posthog-js', () => ({ default: { capture: vi.fn() } }));

// 광고 단위 탐침 — 목록의 어느 자리에 그리는지만 본다(단위 자체는 adsense-unit.test.tsx).
vi.mock('@/app/_components/AdSenseUnit', () => ({
  AdSenseUnit: ({ placement }: { placement: string }) => (
    <i data-testid="adsense-unit" data-placement={placement} />
  ),
}));

import { ClubExplorePage } from '@/app/clubs/_pages/ClubExplorePage';

const BASE = 'http://localhost:8080/api/v1';
const server = setupServer();
const apiClient = createApiClient({ baseUrl: BASE, authTransport: 'cookie' });

function club(id: number): ClubSummary {
  return {
    id,
    name: `동아리${id}`,
    category: 'ART',
    division: '예술분과',
    college: null,
    department: null,
    logoUrl: null,
    status: 'ACTIVE',
    tags: [],
    tagline: null,
    centralClub: true,
    activeRecruitment: null,
  };
}

function seedClubs(count: number) {
  const clubPage: PageResponse<ClubSummary> = {
    content: Array.from({ length: count }, (_, index) => club(index + 1)),
    page: 0,
    size: 20,
    totalElements: count,
    totalPages: 1,
    hasNext: false,
  };
  server.use(
    http.get(`${BASE}/clubs`, () => HttpResponse.json({ ok: true, data: clubPage, message: null })),
  );
}

function stubViewport(isMobile: boolean) {
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: isMobile,
    media: query,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
}

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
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
  return render(
    <Wrapper>
      <ClubExplorePage />
    </Wrapper>,
  );
}

/** 모바일 트리의 목록 행 링크 — 데스크탑 트리(카드)가 먼저 그려지므로 같은 동아리의 둘째 링크가 모바일 행이다. */
async function findMobileRow(name: string) {
  const [, mobileRow] = await screen.findAllByRole('link', { name: new RegExp(name) });
  if (mobileRow === undefined) throw new Error(`${name} 모바일 행이 그려지지 않았다`);
  return mobileRow;
}

const follows = (first: Element, second: Element) =>
  Boolean(first.compareDocumentPosition(second) & Node.DOCUMENT_POSITION_FOLLOWING);

describe('ClubExplorePage — 모바일 목록 인피드 광고', () => {
  it('모바일 폭이면 다섯째 행과 여섯째 행 사이에 광고 한 자리를 그린다', async () => {
    stubViewport(true);
    seedClubs(8);
    renderExplore();

    const fifthRow = await findMobileRow('동아리5');
    const sixthRow = await findMobileRow('동아리6');
    const units = screen.getAllByTestId('adsense-unit');
    expect(units).toHaveLength(1);
    const [unit] = units;
    if (unit === undefined) throw new Error('광고 단위가 그려지지 않았다');
    expect(unit).toHaveAttribute('data-placement', 'clubListFeed');
    expect(follows(fifthRow, unit)).toBe(true);
    expect(follows(unit, sixthRow)).toBe(true);
  });

  it('행이 다섯 개 이하면 그리지 않는다 — 광고가 목록 끝에 놓이지 않게', async () => {
    stubViewport(true);
    seedClubs(5);
    renderExplore();

    await findMobileRow('동아리5');
    expect(screen.queryByTestId('adsense-unit')).toBeNull();
  });

  it('데스크탑 폭이면 그리지 않는다 — 숨은 모바일 트리에 광고를 요청하지 않는다', async () => {
    stubViewport(false);
    seedClubs(8);
    renderExplore();

    await findMobileRow('동아리6');
    expect(screen.queryByTestId('adsense-unit')).toBeNull();
  });
});
