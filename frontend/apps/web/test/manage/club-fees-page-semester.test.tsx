import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { FeeBill, FeeStatus } from '@duing/types';

vi.mock('@/app/_components/toast/ToastProvider', () => ({ useToast: () => ({ addToast: vi.fn() }) }));
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { FeeLedgerCard } from '@/app/manage/_components/dashboard/FeeLedgerCard';
import { ClubFeesPage } from '@/app/manage/clubs/[clubId]/fees/_pages/ClubFeesPage';

// 청구 탭의 세 보기(이번 학기·전체 기간·이전 학기 미납). 오늘은 2026-12-30 — 이번 학기는 2026-09-01 부터다.
// 가짜 서버가 목록과 요약을 같은 청구에서 같은 조건으로 만든다 — 화면의 건수·금액과 목록이 어긋나면 드러난다.
const CLUB_ID = 1;
const LEADER_URL = `http://localhost:8080/api/v1/leader/clubs/${CLUB_ID}`;
const SEMESTER_START = '2026-09-01';
const DAY_BEFORE = '2026-08-31';
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const failure = () => HttpResponse.json({ ok: false, message: '서버 오류', data: null }, { status: 500 });

const UNPAID_STATUSES: FeeStatus[] = ['PENDING', 'PARTIAL_PAID', 'OVERDUE'];
const POLICIES = [
  { id: 1, name: '월 회비', amount: 10000, billingType: 'MONTHLY', targetType: 'ALL_MEMBERS', active: true },
  { id: 2, name: '연 회비', amount: 30000, billingType: 'YEARLY', targetType: 'ALL_MEMBERS', active: true },
];
const MEMBER = { memberId: 11, userId: 42, name: '김민지', studentId: '20210001', role: 'MEMBER', joinedAt: '2026-03-01' };

let serverBills: FeeBill[] = [];
let listRequests: URLSearchParams[] = [];
let summaryRequests: URLSearchParams[] = [];

let nextBillId = 1;
function bill(billingStartDate: string, status: FeeStatus = 'PENDING', over: Partial<FeeBill> = {}): FeeBill {
  const amount = 15000;
  const paidAmount = status === 'PAID' ? amount : 0;
  return {
    id: nextBillId++,
    clubId: CLUB_ID,
    userId: MEMBER.userId,
    feePolicyId: 1,
    amount,
    billingPeriod: billingStartDate.slice(0, 7),
    billingStartDate,
    billingEndDate: billingStartDate,
    dueDate: billingStartDate,
    status,
    displayStatus: status,
    paidAmount,
    remainingAmount: amount - paidAmount,
    ...over,
  };
}

/** 서버의 귀속일 — 청구 시작일, 1/1~12/31 인 연 회비는 그해 3/1. */
function attributedOn({ billingStartDate, billingEndDate }: FeeBill) {
  const year = billingStartDate.slice(0, 4);
  return billingStartDate === `${year}-01-01` && billingEndDate === `${year}-12-31` ? `${year}-03-01` : billingStartDate;
}

function matching(query: URLSearchParams) {
  const from = query.get('from');
  const to = query.get('to');
  return serverBills.filter(
    (target) =>
      (from === null || attributedOn(target) >= from) &&
      (to === null || attributedOn(target) <= to) &&
      (query.get('unpaidOnly') !== 'true' || UNPAID_STATUSES.includes(target.status)) &&
      (!query.has('status') || target.displayStatus === query.get('status')) &&
      (!query.has('billingPeriod') || target.billingPeriod === query.get('billingPeriod')) &&
      (!query.has('userId') || target.userId === Number(query.get('userId'))),
  );
}

function summaryOf(query: URLSearchParams) {
  const billed = matching(query).filter((target) => target.status !== 'CANCELLED');
  const sum = (amounts: number[]) => amounts.reduce((total, amount) => total + amount, 0);
  const countOf = (status: FeeStatus) => billed.filter((target) => target.displayStatus === status).length;
  const totalBilled = sum(billed.map((target) => target.amount));
  const totalPaid = sum(billed.map((target) => target.paidAmount));
  return {
    totalBilled,
    totalPaid,
    outstanding: totalBilled - totalPaid,
    collectionRate: totalBilled === 0 ? 0 : Math.round((totalPaid / totalBilled) * 100),
    billCount: billed.length,
    pendingCount: countOf('PENDING'),
    partialPaidCount: countOf('PARTIAL_PAID'),
    overdueCount: countOf('OVERDUE'),
    paidCount: countOf('PAID'),
  };
}

const server = setupServer(
  http.get(`${LEADER_URL}/fee-bills`, ({ request }) => {
    const query = new URL(request.url).searchParams;
    listRequests.push(query);
    const page = Number(query.get('page'));
    const size = Number(query.get('size'));
    const matched = matching(query);
    return json({
      content: matched.slice(page * size, (page + 1) * size),
      page,
      size,
      totalElements: matched.length,
      totalPages: Math.ceil(matched.length / size),
      hasNext: (page + 1) * size < matched.length,
    });
  }),
  http.get(`${LEADER_URL}/fee-bills/summary`, ({ request }) => {
    const query = new URL(request.url).searchParams;
    summaryRequests.push(query);
    return json(summaryOf(query));
  }),
  http.get(`${LEADER_URL}/fee-policies`, () => json(POLICIES)),
  http.get(`http://localhost:8080/api/v1/clubs/${CLUB_ID}/members`, () => json([MEMBER])),
  http.post<{ policyId: string }, { billingPeriod: string }>(
    `${LEADER_URL}/fee-policies/:policyId/bills`,
    async ({ params, request }) => {
      const { billingPeriod } = await request.json();
      serverBills = [
        params.policyId === '2'
          ? bill(`${billingPeriod}-01-01`, 'PENDING', { billingPeriod, billingEndDate: `${billingPeriod}-12-31` })
          : bill(`${billingPeriod}-01`),
        ...serverBills,
      ];
      return json({ created: 1, skipped: 0, skippedUserIds: [] });
    },
  ),
  http.post<{ billId: string }>(`${LEADER_URL}/fee-bills/:billId/payments`, ({ params }) => {
    serverBills = serverBills.map((target) =>
      target.id === Number(params.billId)
        ? { ...target, status: 'PAID', displayStatus: 'PAID', paidAmount: target.amount, remainingAmount: 0 }
        : target,
    );
    return json(1);
  }),
);

/** 이전 학기 요약(to 조건)만 바꿔 답한다. */
const answerPastSummary = (answer: () => Response | Promise<Response>) =>
  server.use(
    http.get(`${LEADER_URL}/fee-bills/summary`, ({ request }) => {
      const query = new URL(request.url).searchParams;
      return query.has('to') ? answer() : json(summaryOf(query));
    }),
  );

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-30T12:00:00+09:00'));
  // 이번 학기 2건(월 회비 하나·완납 하나), 이전 학기 미납 3건·완납 1건·취소 1건. 그해 연 회비는 3/1 로 쳐 이전 학기다.
  serverBills = [
    bill('2026-12-01'),
    bill('2026-09-01', 'PAID'),
    bill('2026-08-31', 'OVERDUE'),
    bill('2026-03-01', 'OVERDUE'),
    bill('2026-01-01', 'PENDING', { billingPeriod: '2026', billingEndDate: '2026-12-31' }),
    bill('2026-04-01', 'PAID'),
    bill('2026-05-01', 'CANCELLED'),
  ];
  listRequests = [];
  summaryRequests = [];
});
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());

function renderBills(initialBillStatus: FeeStatus | '' = '') {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ClubFeesPage clubId={CLUB_ID} initialTab="bill" initialBillStatus={initialBillStatus} />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  return userEvent.setup();
}

const press = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(await screen.findByRole('button', { name }));
const pageHeading = () => screen.getByRole('heading', { level: 1, name: '회비 관리' });
const conditionsOf = (query: URLSearchParams | undefined) => Object.fromEntries(query ?? []);
const lastListConditions = () => conditionsOf(listRequests.at(-1));
const statusFilter = () => screen.queryByRole('combobox', { name: '청구 상태 필터' });
const PAST_UNPAID_TEXT = '이전 학기 미납 3건 · 45,000원 남음';
const hasText = (text: string) => (_content: string, element: Element | null) =>
  element?.tagName === 'P' && element.textContent?.replace(/\s+/g, ' ').trim() === text;
const EMPTY_SEMESTER = '이번 학기에 시작한 청구가 아직 없어요.';
const PAST_REMAINS = '지난 학기 기록은 전체 기간에 그대로 있어요.';
const NEVER_ISSUED = '아직 발행된 청구가 없어요.';
const isSemesterBill = (target: FeeBill) => attributedOn(target) >= SEMESTER_START;

describe('회비 청구 탭 — 처음 보기', () => {
  it('처음엔 목록과 요약이 from=2026-09-01 로 가고 to 는 없다', async () => {
    renderBills();

    expect(await screen.findByText('총 2건')).toBeInTheDocument();
    expect(await screen.findByText('청구 2건')).toBeInTheDocument();
    expect(listRequests.map(conditionsOf)).toEqual([{ page: '0', size: '20', from: SEMESTER_START }]);
    // 요약은 이번 학기와 이전 학기 미납 줄, 두 번뿐이다.
    expect(summaryRequests.map(conditionsOf)).toEqual(
      expect.arrayContaining([{ from: SEMESTER_START }, { to: DAY_BEFORE }]),
    );
    expect(summaryRequests).toHaveLength(2);
    expect(screen.getByText('이번 학기')).toBeInTheDocument();
    expect(screen.getByText('2026학년도 2학기 · 2026.09.01부터')).toBeInTheDocument();
  });

  it('?status=OVERDUE 로 들어오면 조건 없이 부르고 "전체 기간"이 보인다', async () => {
    renderBills('OVERDUE');

    expect(await screen.findByText('총 2건')).toBeInTheDocument();
    expect(await screen.findByText('청구 6건')).toBeInTheDocument();
    expect(listRequests.map(conditionsOf)).toEqual([{ page: '0', size: '20', status: 'OVERDUE' }]);
    expect(summaryRequests.map(conditionsOf)).toEqual([{}]);
    expect(screen.getByText('전체 기간')).toBeInTheDocument();
    expect(screen.queryByText(/이전 학기 미납/)).not.toBeInTheDocument();
  });
});

describe('운영진 홈 회비 카드에서 온 청구 탭', () => {
  it('홈이 받은 이번 학기·전체 기간 요약을 다시 부르지 않는다', async () => {
    server.use(http.get(`${LEADER_URL}/cashbook/summary`, () => json({ totalIncome: 0, totalExpense: 0, bookBalance: 0 })));
    // 앱과 같은 staleTime(providers.tsx) — 없으면 화면을 옮길 때마다 늘 다시 받는다.
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false, staleTime: 30_000 } } });
    const withProviders = (screenElement: React.ReactNode) => (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{screenElement}</QueryClientProvider>
      </ApiClientProvider>
    );
    const { rerender } = render(withProviders(<FeeLedgerCard clubId={CLUB_ID} />));
    await screen.findByText('전체 기간 합계');
    expect(summaryRequests.map(conditionsOf)).toEqual([{ from: SEMESTER_START }, {}]);

    rerender(withProviders(<ClubFeesPage clubId={CLUB_ID} initialTab="bill" />));
    expect(await screen.findByText('청구 2건')).toBeInTheDocument();
    expect(await screen.findByText(hasText(PAST_UNPAID_TEXT))).toBeInTheDocument();
    await press(userEvent.setup(), '전체 기간 보기');
    expect(await screen.findByText('청구 6건')).toBeInTheDocument();
    // 새로 나간 요약은 이전 학기 미납 줄뿐이다.
    expect(summaryRequests.slice(2).map(conditionsOf)).toEqual([{ to: DAY_BEFORE }]);
  });
});

describe('회비 청구 탭 — 이전 학기 미납 줄', () => {
  it('이전 요약(to=2026-08-31)에 미납 3건이면 "이전 학기 미납 3건 · 45,000원 남음"과 보기 버튼', async () => {
    renderBills();

    expect(await screen.findByText(hasText(PAST_UNPAID_TEXT))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '보기' })).toHaveAccessibleDescription(PAST_UNPAID_TEXT);
  });

  it('0건이면 줄이 없다', async () => {
    serverBills = [bill('2026-12-01'), bill('2026-04-01', 'PAID'), bill('2026-05-01', 'CANCELLED')];
    renderBills();

    await screen.findByText('청구 1건');
    await waitFor(() => expect(summaryRequests).toHaveLength(2));
    expect(screen.queryByText(/이전 학기 미납/)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '보기' })).not.toBeInTheDocument();
  });

  it('이 조회만 500 이면 줄만 없고 나머지는 보인다', async () => {
    let failedCount = 0;
    answerPastSummary(() => {
      failedCount += 1;
      return failure();
    });
    renderBills();

    expect(await screen.findByText('청구 2건')).toBeInTheDocument();
    expect(await screen.findByText('총 2건')).toBeInTheDocument();
    await waitFor(() => expect(failedCount).toBe(1));
    expect(screen.queryByText(/이전 학기 미납/)).not.toBeInTheDocument();
    expect(screen.queryByText(/불러오지 못했어요/)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '청구 발행' })).toBeInTheDocument();
  });
});

describe('회비 청구 탭 — 이전 학기 미납 보기', () => {
  it('[보기]를 누르면 필터가 비워지고 to=2026-08-31&unpaidOnly=true, 상태 필터가 없다', async () => {
    const user = renderBills();
    await screen.findByText('총 2건');
    await user.selectOptions(screen.getByRole('combobox', { name: '청구 상태 필터' }), 'PAID');
    await user.type(screen.getByLabelText('회차'), '2026-09');
    await user.type(screen.getByRole('textbox', { name: '부원 검색' }), '민지');
    await press(user, '김민지 · 20210001');
    await waitFor(() => expect(lastListConditions()).toMatchObject({ status: 'PAID', billingPeriod: '2026-09', userId: '42' }));

    await press(user, '보기');

    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    expect(lastListConditions()).toEqual({ page: '0', size: '20', to: DAY_BEFORE, unpaidOnly: 'true' });
    // 줄이 말한 건수·금액과 목록이 같다.
    expect(screen.getByText(hasText(PAST_UNPAID_TEXT))).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    // 요약 카드·청구 발행·세 필터를 숨긴다.
    expect(statusFilter()).not.toBeInTheDocument();
    expect(screen.queryByLabelText('회차')).not.toBeInTheDocument();
    expect(screen.queryByText('부원')).not.toBeInTheDocument();
    expect(screen.queryByText('수납률')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '청구 발행' })).not.toBeInTheDocument();
    // 누른 버튼이 사라진다 — 포커스는 화면 제목으로.
    expect(pageHeading()).toHaveFocus();
  });

  it('?status=OVERDUE 로 들어와 [이번 학기로] → [보기]를 눌러도 status 가 실리지 않는다', async () => {
    const user = renderBills('OVERDUE');
    await screen.findByText('총 2건');

    await press(user, '이번 학기로');
    // 필터는 두 보기 사이에서 남는다.
    await waitFor(() => expect(lastListConditions()).toEqual({ page: '0', size: '20', from: SEMESTER_START, status: 'OVERDUE' }));
    expect(statusFilter()).toHaveValue('OVERDUE');

    await press(user, '보기');
    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    expect(lastListConditions()).toEqual({ page: '0', size: '20', to: DAY_BEFORE, unpaidOnly: 'true' });

    await press(user, '이번 학기로');
    await waitFor(() => expect(statusFilter()).toHaveValue(''));
    expect(listRequests.slice(-1).map(conditionsOf)).toEqual([{ page: '0', size: '20', from: SEMESTER_START }]);
    expect(pageHeading()).toHaveFocus();
  });

  it('이전 미납이 0건이 되면 "이전 학기 미납이 없어요."와 [이번 학기로]', async () => {
    const user = renderBills();
    await press(user, '보기');
    await screen.findByText('총 3건');

    // 다른 운영진이 모두 처리했다 — 다시 들어와 받으면 0건이다.
    serverBills = serverBills.filter(isSemesterBill);
    await user.click(screen.getByRole('tab', { name: '정책' }));
    await user.click(screen.getByRole('tab', { name: '청구' }));

    expect(await screen.findByText('이전 학기 미납이 없어요.')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/건 · .*남음/)).not.toBeInTheDocument());
    expect(screen.queryByText('발행된 청구가 없습니다.')).not.toBeInTheDocument();
    await press(user, '이번 학기로');
    expect(await screen.findByText('총 2건')).toBeInTheDocument();
  });

  it('이전 요약만 실패해도 목록은 보이고, 건수·금액은 말하지 않는다', async () => {
    const user = renderBills();
    await screen.findByRole('button', { name: '보기' });
    answerPastSummary(failure);
    await press(user, '보기');

    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText(/45,000원 남음/)).not.toBeInTheDocument());
    expect(screen.getByText('이전 학기 미납')).toBeInTheDocument();
  });
});

describe('회비 청구 탭 — 이번 학기 0건', () => {
  beforeEach(() => {
    serverBills = serverBills.filter((target) => !isSemesterBill(target));
  });

  it('이전 기록이 있으면 전체 기간에 있다고 한 번만 말하고, 미납 줄이 그 위에 온다', async () => {
    renderBills();

    expect(await screen.findByText(PAST_REMAINS)).toBeInTheDocument();
    expect(screen.getAllByText(EMPTY_SEMESTER)).toHaveLength(1);
    await waitFor(() => expect(screen.queryByRole('status', { name: '청구 목록 불러오는 중' })).not.toBeInTheDocument());
    expect(screen.queryByText(/발행된 청구가 없/)).not.toBeInTheDocument();
    const unpaidLine = screen.getByText(hasText(PAST_UNPAID_TEXT));
    expect(unpaidLine.compareDocumentPosition(screen.getByText(EMPTY_SEMESTER))).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.getAllByRole('button', { name: '청구 발행' })).toHaveLength(1);
  });

  it('이전 기록도 없으면 지금 문구를 한 번만 보인다', async () => {
    serverBills = [];
    renderBills();

    expect(await screen.findByText(NEVER_ISSUED)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('status', { name: '청구 목록 불러오는 중' })).not.toBeInTheDocument());
    expect(screen.queryByText(EMPTY_SEMESTER)).not.toBeInTheDocument();
    expect(screen.queryByText('발행된 청구가 없습니다.')).not.toBeInTheDocument();
  });

  it.each([
    ['500 이면', () => failure()],
    ['받는 중이면', () => new Promise<Response>(() => {})],
  ])('이번 학기 0건인데 이전 요약이 %s 이전 기록이 없다고 말하지 않는다', async (_label, answer) => {
    answerPastSummary(answer);
    renderBills();

    expect(await screen.findByText(EMPTY_SEMESTER)).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('status', { name: '청구 목록 불러오는 중' })).not.toBeInTheDocument());
    expect(screen.queryByText(NEVER_ISSUED)).not.toBeInTheDocument();
    expect(screen.queryByText(PAST_REMAINS)).not.toBeInTheDocument();
  });

  it('빈 안내의 버튼으로 첫 청구를 발행하면 요약 카드로 바뀌고 포커스는 청구 발행 버튼에 남는다', async () => {
    const user = renderBills();
    await screen.findByText(PAST_REMAINS);

    await issue(user, '1', /청구 회차/, '2026-12');

    expect(await screen.findByText('총 1건')).toBeInTheDocument();
    expect(screen.getByText('이번 학기')).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_SEMESTER)).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: '청구 발행' })).toHaveFocus());
  });
});

describe('회비 청구 탭 — 보기 바꾸기', () => {
  it('이번 학기에서 필터 결과가 없으면 [전체 기간에서 찾기], 누르면 필터를 유지한 채 전체', async () => {
    const user = renderBills();
    await screen.findByText('총 2건');
    await user.selectOptions(screen.getByRole('combobox', { name: '청구 상태 필터' }), 'OVERDUE');

    await press(user, '전체 기간에서 찾기');

    expect(await screen.findByText('전체 기간')).toBeInTheDocument();
    await waitFor(() => expect(lastListConditions()).toEqual({ page: '0', size: '20', status: 'OVERDUE' }));
    expect(await screen.findByText('총 2건')).toBeInTheDocument();
    expect(statusFilter()).toHaveValue('OVERDUE');
    expect(screen.queryByRole('button', { name: '전체 기간에서 찾기' })).not.toBeInTheDocument();
    expect(pageHeading()).toHaveFocus();
  });

  it('2쪽에서 보기를 바꾸면 1쪽으로 가고, 옛 쪽 번호로는 부르지 않는다', async () => {
    serverBills = Array.from({ length: 25 }, () => bill('2026-10-01'));
    const user = renderBills();
    await screen.findByText('1 / 2');
    await user.click(screen.getByRole('button', { name: '다음' }));
    await screen.findByText('2 / 2');
    listRequests = [];

    await press(user, '전체 기간 보기');
    await waitFor(() => expect(screen.getByText('1 / 2')).toBeInTheDocument());
    expect(listRequests.map(conditionsOf)).toEqual([{ page: '0', size: '20' }]);
    expect(pageHeading()).toHaveFocus();

    // 이번 학기의 2쪽을 기억하고 있지 않다.
    await press(user, '이번 학기로');
    await waitFor(() => expect(listRequests).toHaveLength(2));
    expect(lastListConditions()).toEqual({ page: '0', size: '20', from: SEMESTER_START });
  });

  it('탭을 옮겼다 와도 고른 보기가 남는다', async () => {
    const user = renderBills();
    await press(user, '전체 기간 보기');
    await user.click(screen.getByRole('tab', { name: '정책' }));
    await user.click(screen.getByRole('tab', { name: '청구' }));

    expect(screen.getByText('전체 기간')).toBeInTheDocument();
    expect(await screen.findByText('총 7건')).toBeInTheDocument();
  });
});

async function issue(user: ReturnType<typeof userEvent.setup>, policyId: string, periodLabel: RegExp, period: string) {
  await press(user, '청구 발행');
  const dialog = await screen.findByRole('dialog', { name: '회비 청구 발행' });
  await user.selectOptions(await within(dialog).findByRole('combobox', { name: '회비 정책 선택' }), policyId);
  await user.type(within(dialog).getByLabelText(periodLabel), period);
  await user.click(within(dialog).getByRole('button', { name: '발행' }));
  await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
}

describe('회비 청구 탭 — 발행한 뒤', () => {
  it('연 회비 2026 을 발행하면 전체 기간으로 바뀐다', async () => {
    const user = renderBills();
    await screen.findByText('총 2건');

    await issue(user, '2', /청구 연도/, '2026');

    expect(await screen.findByText('전체 기간')).toBeInTheDocument();
    expect(await screen.findByText('총 8건')).toBeInTheDocument();
    expect(lastListConditions()).toEqual({ page: '0', size: '20' });
    await waitFor(() => expect(screen.getByRole('button', { name: '청구 발행' })).toHaveFocus());
  });

  it('2026-12 월 회비면 이번 학기에 머문다', async () => {
    const user = renderBills();
    await screen.findByText('총 2건');

    await issue(user, '1', /청구 회차/, '2026-12');

    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    expect(screen.getByText('이번 학기')).toBeInTheDocument();
    expect(lastListConditions()).toEqual({ page: '0', size: '20', from: SEMESTER_START });
  });

  it('지난 귀속일 청구를 발행하면 회차·부원·상태 필터도 비워 방금 발행한 청구가 보인다', async () => {
    const user = renderBills();
    await screen.findByText('총 2건');
    await user.selectOptions(screen.getByRole('combobox', { name: '청구 상태 필터' }), 'PAID');
    await user.type(screen.getByLabelText('회차'), '2026-09');
    await user.type(screen.getByRole('textbox', { name: '부원 검색' }), '민지');
    await press(user, '김민지 · 20210001');
    await waitFor(() => expect(lastListConditions()).toMatchObject({ status: 'PAID', billingPeriod: '2026-09', userId: '42' }));

    await issue(user, '1', /청구 회차/, '2026-08');

    expect(await screen.findByText('총 8건')).toBeInTheDocument();
    expect(lastListConditions()).toEqual({ page: '0', size: '20' });
    expect(statusFilter()).toHaveValue('');
    expect(screen.getByLabelText('회차')).toHaveValue('');
    expect(screen.queryByRole('button', { name: '부원 필터 해제' })).not.toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: '청구 발행' })).toHaveFocus());
  });
});

describe('회비 청구 탭 — 납부 기록 창을 닫은 뒤 포커스', () => {
  const openRecord = async (user: ReturnType<typeof userEvent.setup>) => {
    const recordButton = (await screen.findAllByRole('button', { name: '납부 기록' }))[0]!;
    await user.click(recordButton);
    return { recordButton, dialog: await screen.findByRole('dialog', { name: '납부 기록' }) };
  };

  it('기록에 성공하면 화면 제목으로 간다 — 완납이면 누른 버튼이 잠긴다', async () => {
    const user = renderBills();
    const { dialog } = await openRecord(user);
    await user.click(within(dialog).getByRole('button', { name: '기록' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(pageHeading()).toHaveFocus());
    await waitFor(() => expect(screen.getAllByRole('button', { name: '납부 기록' })[0]).toBeDisabled());
    expect(pageHeading()).toHaveFocus();
  });

  it('취소하고 닫으면 누른 버튼으로 돌아간다', async () => {
    const user = renderBills();
    const { recordButton, dialog } = await openRecord(user);
    await user.click(within(dialog).getByRole('button', { name: '취소' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(recordButton).toHaveFocus());
  });
});
