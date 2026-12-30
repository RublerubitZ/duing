import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import type { AdminFeeClubSummary, AdminFeeDashboard } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { AdminFeesPage } from '@/app/admin/fees/_pages/AdminFeesPage';

// 기간·정렬은 주소가 진실이다 — replace 가 쓴 주소를 화면이 되읽게 잇는다.
const { navigation } = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  return {
    navigation: {
      search: '',
      push: vi.fn(),
      replace: (url: string) => {
        navigation.search = url.split('?')[1] ?? '';
        listeners.forEach((notify) => notify());
      },
      subscribe: (listener: () => void) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
    },
  };
});
vi.mock('next/navigation', async () => {
  const { useSyncExternalStore } = await import('react');
  return {
    useRouter: () => navigation,
    useSearchParams: () =>
      new URLSearchParams(useSyncExternalStore(navigation.subscribe, () => navigation.search)),
  };
});

/** 회비 감사 목록의 모바일(768px 미만) 모양 — 미수금 카드와 한 줄 목록. 검색·필터·기간 환산은 admin-fees-list.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

// 서버 계산 그대로다: 미수금 = 청구 − 수납, 미사용은 활성 정책도 청구도 없는 동아리라 회원 수 말고는 전부 0·null.
const makeClub = (overrides: Partial<AdminFeeClubSummary> = {}): AdminFeeClubSummary => ({
  clubId: 10, clubName: '들꽃', clubStatus: 'ACTIVE', feeUsing: true, activePolicyCount: 1, memberCount: 7,
  billCount: 5, totalBilled: 135_000, totalPaid: 23_800, outstanding: 111_200, unpaidMemberCount: 4,
  lastPaidAt: '2026-08-31T15:00:00Z', lastTransactionAt: null, ...overrides,
});
const UNUSED = {
  feeUsing: false, activePolicyCount: 0, billCount: 0, totalBilled: 0, totalPaid: 0, outstanding: 0,
  unpaidMemberCount: 0, lastPaidAt: null,
} as const;
const makeDashboard = (overrides: Partial<AdminFeeDashboard> = {}): AdminFeeDashboard => ({
  clubCount: 22, feeUsingClubCount: 2, totalBilled: 135_000, totalPaid: 23_800, totalOutstanding: 111_200,
  collectionRate: 17.6, openOpinionCount: 3,
  recentActivity: { since: '2026-12-28T15:00:00Z', eventCounts: { FEE_PAYMENT_RECORDED: 2 }, newOpinionCount: 1 },
  ...overrides,
});

let clubs: AdminFeeClubSummary[] = [];
let dashboard = makeDashboard();
let listRequests: string[] = [];
let dashboardRequests: string[] = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();

const server = setupServer(
  http.get('*/admin/fees/dashboard', ({ request }) => {
    dashboardRequests.push(new URL(request.url).search);
    return json(dashboard);
  }),
  http.get('*/admin/fees', ({ request }) => {
    listRequests.push(new URL(request.url).search);
    return json({
      content: clubs, page: 0, size: 20, totalElements: clubs.length, totalPages: clubs.length > 0 ? 1 : 0, hasNext: false,
    });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
  clubs = [makeClub()];
  dashboard = makeDashboard();
  listRequests = [];
  dashboardRequests = [];
  navigation.search = '';
  navigation.push.mockClear();
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <AdminFeesPage />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
const resizeTo = (desktop: boolean) => {
  isDesktop = desktop;
  act(() => widthListeners.forEach((notify) => notify()));
};
const findCard = () => screen.findByRole('region', { name: '회비 전체 현황' });
const findRow = (clubName: string) => screen.findByRole('button', { name: new RegExp(`^${clubName}`) });

describe('회비 감사 목록 — 모바일', () => {
  it('표의 아홉 열이 모두 줄에 있다', async () => {
    const TEXT_BY_COLUMN = {
      동아리: '들꽃', 정책: '정책 1개', 회원: '회원 7명', '청구 건수': '청구 5건', 청구액: '청구 135,000원',
      수납액: '수납 23,800원', 미수금: '미수금 111,200원', '미납 인원': '미납 4명', '최근 납부': '최근 납부 2026.09.01',
    };
    renderPage();
    const row = await findRow('들꽃');
    Object.values(TEXT_BY_COLUMN).forEach((text) => expect(row).toHaveTextContent(text));
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    // 표에 열이 늘면 여기서 걸린다 — 줄에도 더해야 한다.
    resizeTo(true);
    expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(Object.keys(TEXT_BY_COLUMN));
    expect(screen.queryByRole('region', { name: '회비 전체 현황' })).not.toBeInTheDocument();
  });

  it('납부가 없으면 날짜 대신 납부 없음, 미수금이 0 이면 경고색을 쓰지 않는다', async () => {
    clubs = [
      makeClub({ clubName: '코드브루', totalPaid: 0, outstanding: 135_000, lastPaidAt: null }),
      makeClub({ clubId: 11, clubName: '소리결', totalPaid: 135_000, outstanding: 0, unpaidMemberCount: 0 }),
    ];
    renderPage();

    expect(await findRow('코드브루')).toHaveTextContent('청구 5건 · 미납 4명 · 납부 없음');
    expect(within(await findRow('코드브루')).getByText(/135,000원$/, { selector: '.font-bold' })).toHaveClass('text-coral-deep');
    expect(within(await findRow('소리결')).getByText(/0원$/, { selector: '.font-bold' })).not.toHaveClass('text-coral-deep');
  });

  it('전체 기간 미수금이 고른 기간보다 많은 동아리에만 그 줄이 있다', async () => {
    clubs = [
      makeClub({ clubName: '들꽃', totalOutstandingAllTime: 141_200 }),
      makeClub({ clubId: 11, clubName: '소리결', billCount: 0, totalBilled: 0, totalPaid: 0, outstanding: 0, unpaidMemberCount: 0, totalOutstandingAllTime: 160_000 }),
      makeClub({ clubId: 12, clubName: '코드브루', totalOutstandingAllTime: 111_200 }),
      makeClub({ clubId: 13, clubName: '옛 서버' }),
    ];
    renderPage();

    expect(await findRow('들꽃')).toHaveTextContent('전체 기간 미수금 141,200원');
    expect(await findRow('소리결')).toHaveTextContent('전체 기간 미수금 160,000원');
    expect(await findRow('코드브루')).not.toHaveTextContent('전체 기간');
    expect(await findRow('옛 서버')).not.toHaveTextContent('전체 기간');
  });

  it('회비를 쓰지 않는 동아리는 회원 수와 회비 미사용만 적는다 — 0 원으로 보이지 않는다', async () => {
    clubs = [makeClub({ ...UNUSED, clubName: '새벽별', clubStatus: 'INACTIVE' })];
    renderPage();

    expect((await findRow('새벽별')).textContent).toBe('새벽별 비활성 회비 미사용 회원 7명');
  });

  it('줄을 누르면 그 동아리의 상세로 간다', async () => {
    const user = userEvent.setup();
    renderPage();

    await user.click(await findRow('들꽃'));

    expect(navigation.push).toHaveBeenCalledWith('/admin/fees/10');
  });

  it('지난 학기를 고르고 줄을 누르면 상세도 지난 학기로 연다', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.selectOptions(screen.getByRole('combobox', { name: '기간' }), 'PREV_SEMESTER');

    await waitFor(() => expect(listRequests.at(-1)).toContain('from=2026-03-01&to=2026-08-31'));
    await user.click(await findRow('들꽃'));

    expect(navigation.push).toHaveBeenCalledWith('/admin/fees/10?period=PREV_SEMESTER');
  });

  it('카드에 전체 기간 미수금이 있고, 전체를 고르거나 값이 없으면 없다', async () => {
    dashboard = makeDashboard({ totalOutstandingAllTime: 141_200 });
    const user = userEvent.setup();
    renderPage();
    expect(await findCard()).toHaveTextContent('전체 기간 미수금 141,200원');

    await user.selectOptions(screen.getByRole('combobox', { name: '기간' }), 'ALL');
    await waitFor(() => expect(dashboardRequests.at(-1)).toBe(''));
    expect(await findCard()).not.toHaveTextContent('전체 기간');

    dashboard = makeDashboard();
    await user.selectOptions(screen.getByRole('combobox', { name: '기간' }), 'LAST_30D');
    await waitFor(() => expect(dashboardRequests.at(-1)).toBe('?from=2026-11-29&to=2026-12-29'));
    expect(await findCard()).not.toHaveTextContent('전체 기간');
  });

  it('이번 학기에 시작한 청구가 없으면 카드에 적는다', async () => {
    dashboard = makeDashboard({ totalBilled: 0, totalPaid: 0, totalOutstanding: 0, collectionRate: 0 });
    renderPage();

    expect(await findCard()).toHaveTextContent('이번 학기에 시작한 청구가 아직 없어요.');
  });

  it('자정이 지나 요약만 다시 그려져도 목록과 같은 구간을 본다', async () => {
    vi.setSystemTime(new Date('2026-12-29T23:59:00+09:00'));
    navigation.search = 'period=LAST_30D';
    let answerDashboard = () => {};
    server.use(
      http.get('*/admin/fees/dashboard', async ({ request }) => {
        dashboardRequests.push(new URL(request.url).search);
        await new Promise<void>((resolve) => (answerDashboard = resolve));
        return json(dashboard);
      }),
    );
    renderPage();
    await findRow('들꽃');
    await waitFor(() => expect(dashboardRequests).toHaveLength(1));

    // 목록은 어제 그려졌고, 요약만 오늘 응답을 받아 다시 그려진다.
    vi.setSystemTime(new Date('2026-12-30T00:01:00+09:00'));
    answerDashboard();
    await findCard();

    expect(dashboardRequests).toEqual(['?from=2026-11-29&to=2026-12-29']);
    expect(listRequests.at(-1)).toContain('from=2026-11-29&to=2026-12-29');
  });

  it('기간을 바꿔 새로 받는 동안 이전 기간의 금액을 보이지 않는다', async () => {
    const user = userEvent.setup();
    renderPage();
    await findRow('들꽃');
    await findCard();

    server.use(
      http.get('*/admin/fees', () => delay('infinite')),
      http.get('*/admin/fees/dashboard', () => delay('infinite')),
    );
    await user.selectOptions(screen.getByRole('combobox', { name: '기간' }), 'PREV_SEMESTER');

    expect(await screen.findByText('2026.03.01 ~ 2026.08.31에 시작한 청구')).toBeInTheDocument();
    expect(screen.queryByText(/111,200/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^들꽃/ })).not.toBeInTheDocument();
  });

  it('카드에 숫자 여섯과 오늘 변경이 있고, 경고색은 0 이 아닐 때만 쓴다', async () => {
    renderPage();
    const card = await findCard();
    ['조회 전용', '111,200원 미수금', '수납 23,800원', '청구 135,000원', '수납률 17.6%', '사용 2/22', '진행 중 의견 3건', '오늘: 납부 기록 2 · 신규 의견 1'].forEach(
      (text) => expect(card).toHaveTextContent(text),
    );
    expect(within(card).getByText('111,200원')).toHaveClass('text-coral-deep');
    expect(within(card).getByText('3건')).toHaveClass('text-coral-deep');
  });

  it('미수금과 의견이 0 이면 카드에 경고색이 없고, 오늘 변경이 없으면 그 줄도 없다', async () => {
    dashboard = makeDashboard({
      totalPaid: 135_000, totalOutstanding: 0, collectionRate: 100, openOpinionCount: 0,
      recentActivity: { since: '2026-12-28T15:00:00Z', eventCounts: {}, newOpinionCount: 0 },
    });
    renderPage();

    const card = await findCard();
    expect(within(card).getByText('0원')).not.toHaveClass('text-coral-deep');
    expect(within(card).getByText('0건')).not.toHaveClass('text-coral-deep');
    expect(card).not.toHaveTextContent('오늘');
  });

  it('현황을 받지 못해도 기간을 바꿀 수 있고, 바꾼 기간으로 다시 조회한다', async () => {
    server.use(
      http.get('*/admin/fees/dashboard', ({ request }) => {
        dashboardRequests.push(new URL(request.url).search);
        return HttpResponse.json({ ok: false, message: '잠시 후 다시 시도해 주세요.', data: null }, { status: 400 });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByRole('alert')).toHaveTextContent('전체 현황을 불러오지 못했어요.');

    await user.selectOptions(screen.getByRole('combobox', { name: '기간' }), 'LAST_30D');

    await waitFor(() => expect(dashboardRequests.at(-1)).toBe('?from=2026-11-29&to=2026-12-29'));
    expect(await screen.findByRole('alert')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '기간' })).toHaveValue('LAST_30D');
  });

  it('조건을 바꿔 새 목록을 받는 동안 이전 줄은 흐리게 남는다', async () => {
    const user = userEvent.setup();
    renderPage();
    const busyBox = (await findRow('들꽃')).closest('[aria-busy]');
    expect(busyBox).toHaveAttribute('aria-busy', 'false');

    server.use(http.get('*/admin/fees', () => delay('infinite')));
    await user.selectOptions(screen.getByRole('combobox', { name: '정렬' }), 'NAME');

    await waitFor(() => expect(busyBox).toHaveAttribute('aria-busy', 'true'));
    expect(busyBox).toHaveClass('opacity-60');
    expect(busyBox).toContainElement(await findRow('들꽃'));
  });

  it('찾은 동아리가 없으면 표와 같은 안내를 한 번만 보인다', async () => {
    clubs = [];
    renderPage();

    expect(await screen.findAllByText('조회 결과가 없습니다')).toHaveLength(1);
  });

  it('화면을 열고 폭을 바꿔도 조회는 목록 한 번, 현황 한 번이다', async () => {
    renderPage();
    await findRow('들꽃');
    await findCard();
    resizeTo(true);
    resizeTo(false);

    expect(listRequests).toHaveLength(1);
    expect(dashboardRequests).toHaveLength(1);
  });
});
