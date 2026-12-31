import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, feeQueryKeys } from '@duing/hooks';
import type { ClubMember, FeeBill, FeeBillSummary } from '@duing/types';

const mockAddToast = vi.fn();
vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast: mockAddToast }),
}));

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { FeesHeaderSummary } from '@/app/manage/_components/FeesHeaderSummary';
import { BillList } from '@/app/manage/clubs/[clubId]/fees/_components/BillList';

/** 회비 화면의 모바일(768px 미만) 모양 — 청구 카드·바닥 시트·헤더 요약. 데스크탑은 bill-list 등 기존 테스트. */
const CLUB_ID = 7;
const BILLS_URL = `*/leader/clubs/${CLUB_ID}/fee-bills`;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const failure = (status: number, message: string) => HttpResponse.json({ ok: false, message, data: null }, { status });

const MEMBER: ClubMember = {
  memberId: 1,
  userId: 42,
  name: '김민지',
  studentId: '20210001',
  role: 'MEMBER',
  joinedAt: '2026-01-01T00:00:00Z',
  major: '컴퓨터공학과',
  grade: 'FRESHMAN',
  generation: 12,
  phoneMasked: null,
  feeStatus: 'UNPAID',
};

function bill(over: Partial<FeeBill> = {}): FeeBill {
  return {
    id: 100,
    clubId: CLUB_ID,
    userId: 42,
    feePolicyId: 7,
    amount: 20000,
    billingPeriod: '2026-2학기',
    billingStartDate: '2026-09-01',
    billingEndDate: '2026-12-31',
    dueDate: '2026-10-15',
    status: 'PENDING',
    displayStatus: 'PENDING',
    paidAmount: 0,
    remainingAmount: 20000,
    ...over,
  };
}

function summary(over: Partial<FeeBillSummary> = {}): FeeBillSummary {
  return {
    totalBilled: 100000,
    totalPaid: 12000,
    outstanding: 88000,
    collectionRate: 12,
    billCount: 5,
    pendingCount: 0,
    partialPaidCount: 0,
    overdueCount: 5,
    paidCount: 0,
    ...over,
  };
}

let bills: FeeBill[] = [];
let feeSummary = summary();
let isDesktop = false;
const widthListeners = new Set<() => void>();
const server = setupServer(
  http.get(BILLS_URL, () =>
    json({ content: bills, page: 0, size: 20, totalElements: bills.length, totalPages: 1, hasNext: false }),
  ),
  http.get(`${BILLS_URL}/summary`, () => json(feeSummary)),
  http.get(`*/clubs/${CLUB_ID}/members`, () => json([MEMBER])),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  bills = [bill()];
  feeSummary = summary();
  isDesktop = false;
  widthListeners.clear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  server.resetHandlers();
  mockAddToast.mockClear();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

function renderFees(ui: React.ReactElement) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const view = render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
    </ApiClientProvider>,
  );
  return { queryClient, container: view.container };
}

const widen = () => {
  isDesktop = true;
  act(() => widthListeners.forEach((notify) => notify()));
};

/** 뒤로가기 1회 — popstate 발화 자체를 기다린다(join-requests-mobile 과 같은 하네스). */
async function pressBack() {
  expect(window.history.state.__overlayId).toEqual(expect.any(Number));
  const popped = new Promise<void>((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
  });
  await act(async () => {
    window.history.back();
    await popped;
  });
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 50));
  });
}

const findCard = async () => {
  await screen.findByText('20210001');
  return screen.getByRole('listitem');
};
const openRecordSheet = async () => {
  await userEvent.click(within(await findCard()).getByRole('button', { name: '납부 기록' }));
  return screen.findByRole('dialog', { name: '납부 기록' });
};

describe('회비 청구(모바일) — 카드', () => {
  it.each([
    ['납부 0원(연체 표시)', bill({ displayStatus: 'OVERDUE' }), ['취소', '내역', '납부 기록'], '20,000원 남음'],
    ['일부 납부', bill({ status: 'PARTIAL_PAID', displayStatus: 'PARTIAL_PAID', paidAmount: 12000, remainingAmount: 8000 }), ['영수증', '내역', '납부 기록'], '8,000원 남음'],
    ['완납', bill({ status: 'PAID', displayStatus: 'PAID', paidAmount: 20000, remainingAmount: 0 }), ['영수증', '내역'], '20,000원'],
    ['취소됨', bill({ status: 'CANCELLED', displayStatus: 'CANCELLED' }), ['내역'], '20,000원'],
  ])('%s 청구는 할 수 있는 버튼만 두고, 덜 낸 청구에만 남은 금액을 보인다', async (_label, target, actions, amount) => {
    bills = [target];
    renderFees(<BillList clubId={CLUB_ID} />);
    const card = await findCard();

    const shown = [...card.querySelectorAll('button, a')].map((control) => control.textContent);
    expect(shown).toEqual(actions);
    expect(within(card).getByText(amount)).toBeInTheDocument();
    expect(card).toHaveTextContent('2026-2학기 · 마감 2026.10.15');
  });

  it('취소는 그 청구의 확인 창을, 내역은 그 부원의 납부 내역을 연다', async () => {
    server.use(http.get(`${BILLS_URL}/100/payments`, () => json([])));
    renderFees(<BillList clubId={CLUB_ID} />);
    const card = await findCard();

    await userEvent.click(within(card).getByRole('button', { name: '취소' }));
    const confirm = screen.getByRole('dialog', { name: '청구 취소' });
    expect(confirm).toHaveTextContent('김민지');
    expect(confirm).toHaveTextContent('2026-2학기');
    await userEvent.click(within(confirm).getByRole('button', { name: '닫기' }));

    await userEvent.click(within(card).getByRole('button', { name: '내역' }));
    expect(await screen.findByRole('dialog', { name: '납부 내역 · 김민지' })).toBeInTheDocument();
  });

  it('떠난 부원은 번호로 보인다', async () => {
    bills = [bill({ userId: 99 })];
    renderFees(<BillList clubId={CLUB_ID} />);
    expect(await screen.findByText('부원 #99')).toBeInTheDocument();
  });

  it('나간 부원은 이름·학번과 "나간 부원"으로 보인다', async () => {
    bills = [bill({ userId: 99, memberName: '문태윤', memberStudentId: '22110395', formerMember: true })];
    renderFees(<BillList clubId={CLUB_ID} />);
    expect(await screen.findByText('문태윤')).toHaveTextContent('문태윤 22110395');
    expect(screen.getByText('나간 부원')).toBeInTheDocument();
  });
});

describe('회비 청구(모바일) — 납부 기록 시트', () => {
  it('카드에서 연 시트로 그 청구에 납부를 기록한다', async () => {
    let recorded: unknown = null;
    server.use(
      http.post(`${BILLS_URL}/100/payments`, async ({ request }) => {
        recorded = await request.json();
        return json(1);
      }),
    );
    renderFees(<BillList clubId={CLUB_ID} />);
    const sheet = await openRecordSheet();
    // 열자마자 키보드가 올라오지 않게 닫기 버튼이 첫 초점을 받는다.
    expect(within(sheet).getByRole('button', { name: '창 닫기' })).toHaveFocus();
    await userEvent.click(within(sheet).getByRole('button', { name: '기록' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(recorded).toMatchObject({ amount: 20000, method: 'CASH' });
  });

  it('닫기 버튼으로 닫히고, 보내는 동안에는 닫기·Esc·뒤로 가기로 닫히지 않는다', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(`${BILLS_URL}/100/payments`, async () => {
        await held;
        return failure(409, '이미 처리된 청구입니다.');
      }),
    );
    renderFees(<BillList clubId={CLUB_ID} />);
    await userEvent.click(within(await openRecordSheet()).getByRole('button', { name: '창 닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    const sheet = await openRecordSheet();
    await userEvent.click(within(sheet).getByRole('button', { name: '기록' }));
    await waitFor(() => expect(within(sheet).getByRole('button', { name: '창 닫기' })).toBeDisabled());
    await userEvent.keyboard('{Escape}');
    await pressBack();
    expect(sheet).toBeInTheDocument();

    release();
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('이미 처리된 청구입니다.');
  });

  it('화면이 넓어져도 같은 창이 남아 입력한 값을 잃지 않고, 닫기 버튼만 사라진다', async () => {
    renderFees(<BillList clubId={CLUB_ID} />);
    const sheet = await openRecordSheet();
    await userEvent.type(within(sheet).getByLabelText('메모 (선택)'), '현금으로 받음');

    widen();
    expect(sheet).toBeInTheDocument();
    expect(within(sheet).getByLabelText('메모 (선택)')).toHaveValue('현금으로 받음');
    expect(within(sheet).queryByRole('button', { name: '창 닫기' })).not.toBeInTheDocument();
  });
});

describe('회비 헤더 요약', () => {
  it.each([
    ['연체가 있으면', summary(), '전체 기간 · 연체 5건 · 남은 금액 88,000원'],
    ['연체가 없으면', summary({ overdueCount: 0 }), '전체 기간 · 남은 금액 88,000원'],
    ['다 냈으면', summary({ outstanding: 0, overdueCount: 0 }), '전체 기간 · 남은 회비가 없어요'],
    ['청구가 없으면', summary({ billCount: 0, outstanding: 0, overdueCount: 0 }), '아직 발행된 청구가 없어요'],
  ])('%s 그에 맞는 한 줄을 보인다', async (_label, value, text) => {
    feeSummary = value;
    renderFees(<FeesHeaderSummary clubId={CLUB_ID} />);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it('다시 받기에 실패하면 받아 둔 옛 금액을 말하지 않는다', async () => {
    const { queryClient, container } = renderFees(<FeesHeaderSummary clubId={CLUB_ID} />);
    await screen.findByText('전체 기간 · 연체 5건 · 남은 금액 88,000원');

    server.use(http.get(`${BILLS_URL}/summary`, () => failure(500, '오류')));
    await act(() => queryClient.invalidateQueries({ queryKey: feeQueryKeys.summaryByClub(CLUB_ID) }));
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });

  it('데스크탑에서는 헤더가 숨어 있으므로 조회하지 않는다', async () => {
    isDesktop = true;
    const { queryClient, container } = renderFees(<FeesHeaderSummary clubId={CLUB_ID} />);
    expect(container).toBeEmptyDOMElement();
    expect(queryClient.getQueryCache().getAll()).toHaveLength(0);
  });
});
