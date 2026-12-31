import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, bankQueryKeys } from '@duing/hooks';
import type { BankTransaction, MatchStatus } from '@duing/types';

vi.mock('@/app/_components/toast/ToastProvider', () => ({ useToast: () => ({ addToast: vi.fn() }) }));

import { BankReviewQueue } from '@/app/manage/clubs/[clubId]/fees/_components/BankReviewQueue';

// 검토 대기·매칭 내역의 쪽 보정·다시 받기 상태. API 응답만 msw 로 모킹하고 React Query 는 실제로 돌린다(bill-list-paging.test.tsx 와 같은 틀).
const CLUB_ID = 1;
const PAGE_SIZE = 20;
const API_BASE = 'http://localhost:8080/api/v1';
const TRANSACTIONS_URL = `${API_BASE}/leader/clubs/${CLUB_ID}/bank-transactions`;
const apiClient = createApiClient({ baseUrl: API_BASE });

let pendingAmounts: number[] = [];
let matchedAmounts: number[] = [];
let respondToPending: (page: number) => Promise<void> | void = () => {};

// 금액이 곧 거래 id 다.
const buildDeposit = (amount: number, matchStatus: MatchStatus): BankTransaction => ({
  id: amount,
  transactionAt: '2026-07-01T00:00:00',
  amount,
  counterparty: null,
  transactionType: 'DEPOSIT',
  matchStatus,
  matchedFeeBillId: null,
  candidates: [],
  matchedMemberName: null,
  matchedBillingPeriod: null,
});

const server = setupServer(
  http.get(TRANSACTIONS_URL, async ({ request }) => {
    const query = new URL(request.url).searchParams;
    const page = Number(query.get('page') ?? '0');
    const statuses = query.getAll('status').join();
    if (statuses === 'PENDING') await respondToPending(page);
    // 자동·수동을 한 번에 물어야 매칭 내역이 온다 — 따로 물으면 빈 목록이다.
    const amounts = { PENDING: pendingAmounts, 'AUTO_MATCHED,MANUAL_MATCHED': matchedAmounts }[statuses] ?? [];
    const matchStatus = statuses === 'PENDING' ? 'PENDING' : 'AUTO_MATCHED';
    return HttpResponse.json({
      ok: true,
      message: null,
      data: {
        content: amounts.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE).map((amount) => buildDeposit(amount, matchStatus)),
        page,
        size: PAGE_SIZE,
        totalElements: amounts.length,
        totalPages: Math.ceil(amounts.length / PAGE_SIZE),
        hasNext: (page + 1) * PAGE_SIZE < amounts.length,
      },
    });
  }),
  http.post<{ txId: string }>(`${TRANSACTIONS_URL}/:txId/ignore`, ({ params }) => {
    pendingAmounts = pendingAmounts.filter((amount) => amount !== Number(params.txId));
    return new HttpResponse(null, { status: 204 });
  }),
  http.post<{ txId: string }>(`${TRANSACTIONS_URL}/:txId/unmatch`, ({ params }) => {
    matchedAmounts = matchedAmounts.filter((amount) => amount !== Number(params.txId));
    pendingAmounts = [...pendingAmounts, Number(params.txId)];
    return new HttpResponse(null, { status: 204 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  pendingAmounts = Array.from({ length: PAGE_SIZE + 1 }, (_, index) => index + 1);
  matchedAmounts = [];
  respondToPending = () => {};
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderQueue() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retryDelay: 0, staleTime: 30_000 } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <BankReviewQueue clubId={CLUB_ID} />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return { refetchAll: () => queryClient.invalidateQueries({ queryKey: bankQueryKeys.transactionsByClub(CLUB_ID) }) };
}

describe('BankReviewQueue 검토 대기 쪽 이동', () => {
  it('비웠던 쪽에 거래가 다시 생기면, 받는 동안 빈 목록 대신 로딩을 보이고 그 쪽에 머문다', async () => {
    const user = userEvent.setup();
    const { refetchAll } = renderQueue();

    await user.click(await screen.findByRole('button', { name: '다음' }));
    await screen.findByText('21원');
    await user.click(screen.getByRole('button', { name: '무시' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '무시' }));
    expect(await screen.findByText('1원')).toBeInTheDocument();

    pendingAmounts = [...pendingAmounts, 22];
    await refetchAll();
    let openGate = () => {};
    const gate = new Promise<void>((resolve) => {
      openGate = resolve;
    });
    respondToPending = (page) => (page === 1 ? gate : undefined);
    await user.click(await screen.findByRole('button', { name: '다음' }));

    // 높이를 잡아 둬야 Safari 에서 화면이 앞 섹션으로 밀리지 않는다(jsdom 은 배치를 못 재 클래스로 고정).
    expect(screen.getByRole('status', { name: '검토 대기 불러오는 중' })).toHaveClass('min-h-dvh');
    openGate();
    expect(await screen.findByText('22원')).toBeInTheDocument();
    expect(screen.getByText('21–21 / 21건')).toBeInTheDocument();
  });

  it('다시 받기가 실패해도 받아 둔 목록과 열려 있던 무시 확인 창을 유지한다', async () => {
    const user = userEvent.setup();
    const { refetchAll } = renderQueue();
    await user.click((await screen.findAllByRole('button', { name: '무시' }))[0]!);

    let failedCount = 0;
    respondToPending = () => {
      failedCount += 1;
      throw HttpResponse.json({ ok: false, message: '서버 오류', data: null }, { status: 500 });
    };
    await refetchAll();

    await waitFor(() => expect(failedCount).toBeGreaterThan(0));
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    expect(screen.queryByText('거래를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).not.toBeInTheDocument();
  });
});

describe('BankReviewQueue 매칭 내역 쪽 이동', () => {
  it('뒤쪽의 오래된 매칭을 취소할 수 있고, 검토 대기의 쪽과 섞이지 않는다', async () => {
    const user = userEvent.setup();
    matchedAmounts = Array.from({ length: PAGE_SIZE + 1 }, (_, index) => 101 + index);
    renderQueue();
    const matchedPager = await screen.findByRole('navigation', { name: '매칭 내역 페이지' });
    const pendingPager = await screen.findByRole('navigation', { name: '검토 대기 페이지' });

    await user.click(within(matchedPager).getByRole('button', { name: '다음' }));

    expect(await screen.findByText('121원')).toBeInTheDocument();
    expect(screen.getByText('21–21 / 21건')).toBeInTheDocument();
    expect(within(pendingPager).getByText('1–20 / 21건')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '매칭 내역' }).closest('section')).toHaveFocus();

    await user.click(screen.getByRole('button', { name: '매칭취소' }));
    await user.click(within(screen.getByRole('alertdialog')).getByRole('button', { name: '매칭 취소' }));

    // 비운 쪽에서 앞쪽으로 돌아가고, 취소한 거래는 검토 대기로 넘어간다.
    expect(await screen.findByText('101원')).toBeInTheDocument();
    expect(await within(pendingPager).findByText('1–20 / 22건')).toBeInTheDocument();
    // 앞쪽은 받아 둔 옛 목록부터 보이므로 다시 받기가 끝나길 기다린다.
    await waitFor(() => expect(screen.queryByRole('navigation', { name: '매칭 내역 페이지' })).not.toBeInTheDocument());
  });
});
