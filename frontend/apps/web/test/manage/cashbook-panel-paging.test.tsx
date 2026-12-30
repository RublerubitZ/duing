import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent, { type UserEvent } from '@testing-library/user-event';
import { QueryClient, QueryClientProvider, focusManager } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse, type PathParams } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider, cashbookQueryKeys } from '@duing/hooks';
import type {
  CashbookEntry,
  CreateCashbookEntryPayload,
  PageResponse,
  UpdateCashbookEntryPayload,
} from '@duing/types';

const mockAddToast = vi.fn();
vi.mock('@/app/_components/toast/ToastProvider', () => ({ useToast: () => ({ addToast: mockAddToast }) }));

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import { CashbookPanel } from '@/app/manage/clubs/[clubId]/fees/_components/CashbookPanel';
import { ClubFeesPage } from '@/app/manage/clubs/[clubId]/fees/_pages/ClubFeesPage';

// 장부 목록 페이지 이동(#1752). API 응답만 msw 로 모킹하고 React Query·무효화는 실제로 돌린다 —
// 페이지 이동이 합계 요청을 다시 부르는지, 변경 뒤 같은 page 키를 다시 받는지가 캐시 동작에 달려 있다.
const CLUB_ID = 1;
const CASHBOOK_URL = `http://localhost:8080/api/v1/leader/clubs/${CLUB_ID}/cashbook`;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

// 오늘은 2026-12-30 — 처음 보기인 이번 학기는 2026-09-01 부터다.
const SEMESTER_START = '2026-09-01';
const DAY_BEFORE = '2026-08-31';
const EMPTY_SEMESTER = '이번 학기에 적은 내역이 아직 없어요.';
const NO_MATCH_SEMESTER = '이번 학기에는 조건에 맞는 내역이 없어요.';

// 가짜 서버 상태 — beforeEach 에서 비운다.
let serverEntries: CashbookEntry[] = [];
let listRequests: URLSearchParams[] = [];
let summaryRequests: URLSearchParams[] = [];

const buildEntry = (id: number, over: Partial<CashbookEntry> = {}): CashbookEntry => ({
  id, entryType: 'EXPENSE', source: 'BANK_API', categoryCode: 'OTHER', customCategory: null,
  amount: 1000, description: `항목 ${id}`, transactionDate: '2026-09-03', memo: null,
  attachmentUrl: null, bankTransactionId: id, excluded: false, createdAt: '2026-09-03T00:00:00', ...over,
});

/** id 1..count. 거래일이 같아 id 내림차순 — 1페이지 = id count..count-19, id 1 이 맨 마지막. `oldest` 는 id 1 에만 덮는다. */
function seedEntries(count: number, oldest: Partial<CashbookEntry> = {}) {
  serverEntries = Array.from({ length: count }, (_, index) => buildEntry(index + 1, index === 0 ? oldest : {}));
}

// 서버(CashbookEntryRepositoryImpl.search + PageImpl)와 같게 자른다 — 범위 밖 page 는 content 만 비고 총계는 그대로.
// 날짜·검색어는 거르지 않는다(그 필터 테스트는 요청 파라미터만 본다).
function pageOf(query: URLSearchParams): PageResponse<CashbookEntry> {
  const pageIndex = Number(query.get('page') ?? '0');
  const pageSize = Number(query.get('size') ?? '20');
  const matched = serverEntries
    .filter((entry) => !query.has('entryType') || entry.entryType === query.get('entryType'))
    .filter((entry) => !query.has('categoryCode') || entry.categoryCode === query.get('categoryCode'))
    .filter((entry) => query.get('hideExcluded') !== 'true' || !entry.excluded)
    .sort((left, right) => right.transactionDate.localeCompare(left.transactionDate) || right.id - left.id);
  return {
    content: matched.slice(pageIndex * pageSize, (pageIndex + 1) * pageSize),
    page: pageIndex,
    size: pageSize,
    totalElements: matched.length,
    totalPages: Math.ceil(matched.length / pageSize),
    hasNext: (pageIndex + 1) * pageSize < matched.length,
  };
}

const server = setupServer(
  http.get(CASHBOOK_URL, ({ request }) => {
    const query = new URL(request.url).searchParams;
    listRequests.push(query);
    return json(pageOf(query));
  }),
  http.get(`${CASHBOOK_URL}/summary`, ({ request }) => {
    summaryRequests.push(new URL(request.url).searchParams);
    return json({ totalIncome: 0, totalExpense: 0, bookBalance: 0 });
  }),
  http.post<PathParams, CreateCashbookEntryPayload>(CASHBOOK_URL, async ({ request }) => {
    const payload = await request.json();
    const createdId = Math.max(0, ...serverEntries.map((entry) => entry.id)) + 1;
    serverEntries = [
      ...serverEntries,
      buildEntry(createdId, {
        entryType: payload.entryType,
        categoryCode: payload.categoryCode,
        amount: payload.amount,
        description: payload.description,
        transactionDate: payload.transactionDate,
        source: 'MANUAL',
        bankTransactionId: null,
      }),
    ];
    return json(createdId);
  }),
  http.patch<{ entryId: string }, UpdateCashbookEntryPayload>(`${CASHBOOK_URL}/:entryId`, async ({ params, request }) => {
    const payload = await request.json();
    serverEntries = serverEntries.map((entry) =>
      entry.id === Number(params.entryId)
        ? { ...entry, categoryCode: payload.categoryCode, transactionDate: payload.transactionDate ?? entry.transactionDate }
        : entry,
    );
    return new HttpResponse(null, { status: 204 });
  }),
  http.patch<{ entryId: string }, { excluded: boolean }>(
    `${CASHBOOK_URL}/:entryId/exclusion`,
    async ({ params, request }) => {
      const { excluded } = await request.json();
      serverEntries = serverEntries.map((entry) => (entry.id === Number(params.entryId) ? { ...entry, excluded } : entry));
      return new HttpResponse(null, { status: 204 });
    },
  ),
  http.delete<{ entryId: string }>(`${CASHBOOK_URL}/:entryId`, ({ params }) => {
    serverEntries = serverEntries.filter((entry) => entry.id !== Number(params.entryId));
    return new HttpResponse(null, { status: 204 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-30T12:00:00+09:00'));
  serverEntries = [];
  listRequests = [];
  summaryRequests = [];
  mockAddToast.mockClear();
});
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
});
afterAll(() => server.close());

function renderPanel(
  queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } }),
): UserEvent {
  const user = userEvent.setup();
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <CashbookPanel clubId={CLUB_ID} />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  return user;
}

/** 회비 관리 화면을 장부 탭으로 연다 — 다시 시도 성공 뒤 포커스가 갈 화면 제목까지 함께 그린다(#1776). */
function renderFeesPageOnCashbook(): UserEvent {
  const user = userEvent.setup();
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider
        client={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })}
      >
        <ClubFeesPage clubId={CLUB_ID} initialTab="cashbook" />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  return user;
}

const lastListRequest = () => listRequests.at(-1);

const failure = () => HttpResponse.json({ ok: false, message: '서버 오류', data: null }, { status: 500 });

/** 응답을 붙잡아 두는 게이트(apply-page.test.tsx 전례) — open 을 부를 때까지 핸들러가 기다린다. */
function createGate() {
  let open: () => void = () => {};
  const opened = new Promise<void>((resolve) => {
    open = resolve;
  });
  return { opened, open };
}

type ListOverride = { when: (query: URLSearchParams) => boolean; gate?: Promise<void>; fail?: boolean };

/** 조건에 맞는 목록 요청만 붙잡거나(gate) 500 으로 답한다 — 나머지는 가짜 서버 상태대로. 나중에 건 것이 앞선다(server.use). */
function overrideList({ when, gate, fail = false }: ListOverride) {
  server.use(
    http.get(CASHBOOK_URL, async ({ request }) => {
      const query = new URL(request.url).searchParams;
      listRequests.push(query);
      if (when(query)) {
        await gate;
        if (fail) return failure();
      }
      return json(pageOf(query));
    }),
  );
}

const pageIs = (pageIndex: number) => (query: URLSearchParams) => query.get('page') === String(pageIndex);
const listRequestCount = (pageIndex: number) => listRequests.filter(pageIs(pageIndex)).length;

/** 자리 채움 동안 '다음'은 잠겨 있다(이전 조건의 "1 / 2" 가 보인다) — 잠김이 풀린 뒤 누른다. */
async function waitForPagerReady() {
  await waitFor(() => expect(screen.getByRole('button', { name: '다음' })).not.toHaveAttribute('aria-disabled'));
}

async function goToSecondPage(user: UserEvent) {
  await screen.findByText('1 / 2');
  await waitForPagerReady();
  await user.click(screen.getByRole('button', { name: '다음' }));
  await screen.findByText('2 / 2');
}

const filterCases: { name: string; paramKey: string; applyFilter: (user: UserEvent) => Promise<void> }[] = [
  { name: '유형 수입', paramKey: 'entryType', applyFilter: (user) => user.click(screen.getByRole('button', { name: '수입' })) },
  {
    name: '제외 항목 숨기기',
    paramKey: 'hideExcluded',
    applyFilter: (user) => user.click(screen.getByRole('button', { name: '제외 항목 숨기기' })),
  },
  {
    name: '카테고리 회식',
    paramKey: 'categoryCode',
    applyFilter: (user) => user.selectOptions(screen.getByLabelText('카테고리 필터'), 'DINING'),
  },
  {
    name: '시작일',
    paramKey: 'from',
    applyFilter: async () => {
      fireEvent.change(screen.getByLabelText('시작일'), { target: { value: '2026-10-01' } });
    },
  },
  {
    name: '종료일',
    paramKey: 'to',
    applyFilter: async () => {
      fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-09-30' } });
    },
  },
  { name: '검색어', paramKey: 'keyword', applyFilter: (user) => user.type(screen.getByLabelText('장부 검색'), '버스') },
];

describe('금전출납부 패널 — 페이지 이동', () => {
  it('21건 이상이면 총 건수와 쪽 표시가 나오고, 다음·이전은 목록만 다시 부르며 합계는 다시 부르지 않는다', async () => {
    seedEntries(25);
    const user = renderPanel();

    expect(await screen.findByText('총 25건')).toBeInTheDocument();
    expect(screen.getByText('1 / 2')).toBeInTheDocument();
    // 이번 학기와 이월, 두 번이다.
    await waitFor(() => expect(summaryRequests).toHaveLength(2));
    // 합계는 조건 전체를 센다 — 페이지 파라미터가 붙으면 페이지마다 다른 키가 된다.
    expect(summaryRequests.some((query) => query.has('page') || query.has('size'))).toBe(false);

    await user.click(screen.getByRole('button', { name: '다음' }));
    // 새 page 키를 받는 동안 보정이 0 으로 되돌리면 여기서 "2 / 2" 를 찾지 못한다.
    expect(await screen.findByText('2 / 2')).toBeInTheDocument();
    expect(lastListRequest()?.get('page')).toBe('1');
    expect(screen.getAllByRole('listitem')).toHaveLength(5);
    expect(screen.getByText('항목 1')).toBeInTheDocument();
    expect(screen.queryByText('항목 6')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다음' })).toHaveAttribute('aria-disabled', 'true');
    expect(summaryRequests).toHaveLength(2);

    await user.click(screen.getByRole('button', { name: '이전' }));
    expect(await screen.findByText('1 / 2')).toBeInTheDocument();
    expect(summaryRequests).toHaveLength(2);
  });

  it.each(filterCases)('2페이지에서 $name 을(를) 바꾸면 그 필터를 단 목록 요청이 모두 page=0 이다', async ({ paramKey, applyFilter }) => {
    seedEntries(25);
    const user = renderPanel();
    await goToSecondPage(user);
    // 시작일은 처음부터 실려 있다 — 바꾼 뒤의 요청만 본다.
    listRequests = [];

    await applyFilter(user);

    await waitFor(() => expect(listRequests.some((query) => query.has(paramKey))).toBe(true));
    // 마지막 요청만 보면, 결과가 0건인 필터에서 보정이 0 으로 되돌려 리셋 누락을 가린다 — 그 필터를 단 요청 전부를 본다.
    const filteredRequests = listRequests.filter((query) => query.has(paramKey));
    expect(filteredRequests.every((query) => query.get('page') === '0')).toBe(true);
  });

  it('미분류를 분류해 목록에서 빠져도 그 페이지에 항목이 남으면 같은 페이지에 머문다', async () => {
    seedEntries(25); // 모두 BANK_API · 기타(OTHER) = 미분류
    const user = renderPanel();
    await screen.findByText('1 / 2');
    await user.selectOptions(screen.getByLabelText('카테고리 필터'), 'OTHER');
    await waitFor(() => expect(lastListRequest()?.get('categoryCode')).toBe('OTHER'));
    await goToSecondPage(user);

    const firstRow = screen.getAllByRole('listitem')[0]!;
    await user.click(within(firstRow).getByRole('button', { name: '수정' }));
    const dialog = await screen.findByRole('dialog');
    await user.selectOptions(within(dialog).getByLabelText('카테고리'), 'DINING');
    await user.click(within(dialog).getByRole('button', { name: '수정' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('총 24건')).toBeInTheDocument();
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    expect(screen.getAllByRole('listitem')).toHaveLength(4);
    expect(lastListRequest()?.get('page')).toBe('1');
  });

  it('20건 이하면 총 N건과 1 / 1 이 보이고 이전·다음이 모두 비활성이다', async () => {
    seedEntries(3);
    renderPanel();

    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이전' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.getByRole('button', { name: '다음' })).toHaveAttribute('aria-disabled', 'true');
  });

  it('2페이지에서 등록해도 그 페이지에 머물고 총 건수만 는다', async () => {
    seedEntries(25);
    const user = renderPanel();
    await goToSecondPage(user);

    await user.click(screen.getByRole('button', { name: '지출 등록' }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText('금액(원)'));
    await user.type(within(dialog).getByLabelText('금액(원)'), '5000');
    await user.type(within(dialog).getByLabelText('설명'), '새 지출');
    // 기존 항목(2026-09-03)보다 늦은 날 — 1페이지 맨 위로 간다. 오늘 날짜 기본값에 기대지 않는다.
    fireEvent.change(within(dialog).getByLabelText('거래일'), { target: { value: '2026-09-04' } });
    await user.click(within(dialog).getByRole('button', { name: '등록' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('총 26건')).toBeInTheDocument();
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
    expect(lastListRequest()?.get('page')).toBe('1');
  });
});

describe('금전출납부 패널 — 빈 페이지 보정', () => {
  it('마지막 페이지의 마지막 항목을 지우면 빈 페이지에 남지 않고 마지막 유효 페이지로 옮긴다', async () => {
    seedEntries(21, { source: 'MANUAL', bankTransactionId: null });
    const user = renderPanel();
    await goToSecondPage(user);

    await user.click(screen.getByRole('button', { name: '삭제' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));

    expect(await screen.findByText('총 20건')).toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_SEMESTER)).not.toBeInTheDocument();
  });

  // 두 쪽짜리에서는 마지막 유효 페이지가 늘 첫 쪽이라, 첫 쪽으로 보내는 보정과 구별되지 않는다 — 세 쪽으로 가른다.
  it('세 쪽 중 마지막 쪽이 비면 첫 쪽이 아니라 마지막 유효 페이지(2쪽)로 옮긴다', async () => {
    seedEntries(41, { source: 'MANUAL', bankTransactionId: null });
    const user = renderPanel();
    await screen.findByText('1 / 3');
    await user.click(screen.getByRole('button', { name: '다음' }));
    await screen.findByText('2 / 3');
    await user.click(screen.getByRole('button', { name: '다음' }));
    await screen.findByText('3 / 3');

    await user.click(screen.getByRole('button', { name: '삭제' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));

    expect(await screen.findByText('총 40건')).toBeInTheDocument();
    expect(screen.getByText('2 / 2')).toBeInTheDocument();
  });

  it("'제외 항목 숨기기' 중 마지막 페이지의 마지막 항목을 제외하면 마지막 유효 페이지로 옮긴다", async () => {
    seedEntries(21);
    const user = renderPanel();
    await screen.findByText('1 / 2');
    await user.click(screen.getByRole('button', { name: '제외 항목 숨기기' }));
    await waitFor(() => expect(lastListRequest()?.get('hideExcluded')).toBe('true'));
    await goToSecondPage(user);

    await user.click(screen.getByRole('button', { name: '제외' }));

    expect(await screen.findByText('총 20건')).toBeInTheDocument();
    expect(screen.getByText('1 / 1')).toBeInTheDocument();
  });

  it('보정으로 떠난 페이지에 항목이 다시 생기면, 다음이 옛 빈 캐시를 보고 앞 페이지로 튕기지 않는다', async () => {
    seedEntries(21, { source: 'MANUAL', bankTransactionId: null });
    const user = renderPanel();
    await goToSecondPage(user);
    await user.click(screen.getByRole('button', { name: '삭제' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('1 / 1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '지출 등록' }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText('금액(원)'));
    await user.type(within(dialog).getByLabelText('금액(원)'), '5000');
    await user.type(within(dialog).getByLabelText('설명'), '지난 지출');
    // 기존 항목(2026-09-03)보다 이른 날 — 맨 마지막(2페이지)으로 간다.
    fireEvent.change(within(dialog).getByLabelText('거래일'), { target: { value: SEMESTER_START } });
    await user.click(within(dialog).getByRole('button', { name: '등록' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('1 / 2')).toBeInTheDocument();

    // 2페이지 키에는 보정 때 받은 옛 응답(content: [], totalPages: 1)이 무효 표시된 채 남아 있다.
    await user.click(screen.getByRole('button', { name: '다음' }));
    expect(await screen.findByText('2 / 2')).toBeInTheDocument();
    expect(screen.getByText('지난 지출')).toBeInTheDocument();
  });

  it('다시 받은 결과가 0건이면 0페이지 빈 상태로 돌아간다', async () => {
    seedEntries(21, { source: 'MANUAL', bankTransactionId: null });
    // 이 테스트만: 지우는 순간 나머지도 사라진다(다른 운영진이 다 지운 상황).
    server.use(
      http.delete(`${CASHBOOK_URL}/:entryId`, () => {
        serverEntries = [];
        return new HttpResponse(null, { status: 204 });
      }),
    );
    const user = renderPanel();
    await goToSecondPage(user);
    const requestCountBeforeDelete = listRequests.length;

    await user.click(screen.getByRole('button', { name: '삭제' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));

    // 빈 상태 문구는 보정 없이 2페이지에 남아도 뜬다 — 삭제 뒤 page=0 요청이 나갔는지로 보정을 가른다.
    await waitFor(() =>
      expect(listRequests.slice(requestCountBeforeDelete).some((query) => query.get('page') === '0')).toBe(true),
    );
    expect(await screen.findByText(EMPTY_SEMESTER)).toBeInTheDocument();
  });
});

describe('금전출납부 패널 — 조회 실패(#1762)', () => {
  it('첫 조회가 실패하면 빈 안내 대신 실패 안내와 다시 시도를 보이고, 1쪽이라 첫 페이지로는 없다', async () => {
    seedEntries(3);
    overrideList({ when: pageIs(0), fail: true });
    renderPanel();

    expect(await screen.findByText('장부를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다시 시도' })).toHaveAccessibleDescription('장부를 불러오지 못했어요.');
    expect(screen.queryByText(EMPTY_SEMESTER)).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '첫 페이지로' })).not.toBeInTheDocument();
  });

  it('다시 시도 중에는 실패 안내를 두고 같은 버튼이 다시 불러오는 중으로 잠기며, 다시 실패하면 그 버튼이 다시 시도로 돌아온다', async () => {
    seedEntries(3);
    overrideList({ when: pageIs(0), fail: true });
    const user = renderPanel();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });

    const gate = createGate();
    overrideList({ when: pageIs(0), gate: gate.opened, fail: true });
    await user.click(retryButton);

    expect(await screen.findByRole('button', { name: '다시 불러오는 중' })).toBe(retryButton);
    expect(retryButton).toHaveAttribute('aria-disabled', 'true');
    expect(retryButton).toHaveFocus();
    expect(screen.getByText('장부를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.queryByRole('status', { name: '장부 불러오는 중' })).not.toBeInTheDocument();
    await waitFor(() => expect(listRequestCount(0)).toBe(2));
    // 회귀 가드: 다시 받는 중에 또 눌러도 요청이 늘지 않는다(쿼리 캐시에 data 가 없으면 진행 중 요청을 끊지 않고 그 promise 를 돌려준다).
    await user.click(retryButton);

    gate.open();
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBe(retryButton);
    expect(retryButton).toHaveFocus();
    expect(listRequestCount(0)).toBe(2);
    expect(screen.getByText('다시 불러오지 못했어요.')).toHaveAttribute('aria-live', 'polite');
  });

  // 앱은 빠른 실패를 1회 재시도한다(shouldRetryQuery). 재시도 대기 뒤 탭이 가려져 있으면 TanStack 이 재시도를 멈춘다
  // (fetchStatus 'paused' — 재시도를 이어 갈지 볼 때 탭 포커스를 먼저 본다).
  // 이때 isFetching 은 거짓이라, 그것으로 가르면 잠긴 버튼이 '다시 시도'로 풀린다 — fetchStatus 로 가른다.
  it('다시 시도의 재시도 차례에 탭이 가려져 멈춰도(paused) 같은 버튼이 다시 불러오는 중으로 잠겨 있고, 탭이 돌아오면 재시도 결과를 보인다', async () => {
    seedEntries(3);
    overrideList({ when: pageIs(0), fail: true });
    // 이 테스트만: 앱처럼 1회 재시도, 대기 없이.
    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: 1, retryDelay: 0 }, mutations: { retry: false } },
    });
    const user = renderPanel(queryClient);
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    expect(listRequestCount(0)).toBe(2);

    try {
      focusManager.setFocused(false);
      await user.click(retryButton);
      // 다시 시도의 첫 요청이 실패한 뒤 재시도 차례에서 멈춘다 — 가려진 탭이라 다음 요청이 나가지 않는다.
      await waitFor(() =>
        expect(queryClient.getQueryCache().getAll().some((query) => query.state.fetchStatus === 'paused')).toBe(true),
      );
      // 멈춤 알림이 화면에 그려질 틈(알림은 다음 틱에 묶여 나간다).
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 20));
      });
      expect(listRequestCount(0)).toBe(3);
      expect(screen.getByRole('button', { name: '다시 불러오는 중' })).toBe(retryButton);
      expect(retryButton).toHaveAttribute('aria-disabled', 'true');
      expect(screen.getByText('장부를 불러오지 못했어요.')).toBeInTheDocument();

      server.resetHandlers();
      focusManager.setFocused(true);
      expect(await screen.findByText('총 3건')).toBeInTheDocument();
    } finally {
      focusManager.setFocused(undefined);
    }
  });

  it('다시 시도가 성공하면 목록을 보인다', async () => {
    seedEntries(3);
    overrideList({ when: pageIs(0), fail: true });
    const user = renderPanel();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });

    server.resetHandlers();
    await user.click(retryButton);

    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    expect(screen.queryByText('장부를 불러오지 못했어요.')).not.toBeInTheDocument();
  });

  it('다시 시도가 성공하면 사라진 버튼 대신 회비 관리 화면 제목에 포커스가 간다(#1776)', async () => {
    seedEntries(3);
    overrideList({ when: pageIs(0), fail: true });
    const user = renderFeesPageOnCashbook();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });

    server.resetHandlers();
    await user.click(retryButton);

    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    const pageHeading = screen.getByRole('heading', { level: 1, name: '회비 관리' });
    await waitFor(() => expect(pageHeading).toHaveFocus());
    expect(pageHeading).toHaveAttribute('tabindex', '-1');
  });

  it('처음 조회가 성공하면 화면 제목으로 포커스를 옮기지 않는다(#1776)', async () => {
    seedEntries(3);
    renderFeesPageOnCashbook();

    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 1, name: '회비 관리' })).not.toHaveFocus();
    expect(document.body).toHaveFocus();
  });

  it('누른 뒤 받는 동안 다른 곳으로 포커스를 옮겼으면 성공해도 그대로 둔다(#1776)', async () => {
    seedEntries(3);
    overrideList({ when: pageIs(0), fail: true });
    const user = renderFeesPageOnCashbook();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    const gate = createGate();
    overrideList({ when: pageIs(0), gate: gate.opened });

    await user.click(retryButton);
    await screen.findByRole('button', { name: '다시 불러오는 중' });
    const incomeFilter = screen.getByRole('button', { name: '수입' });
    act(() => incomeFilter.focus());
    gate.open();

    await waitFor(() => expect(screen.queryByText('장부를 불러오지 못했어요.')).not.toBeInTheDocument());
    expect(incomeFilter).toHaveFocus();
  });

  it('다시 시도가 다시 실패하면 누른 버튼에 포커스가 남고 제목으로 옮기지 않는다(#1776)', async () => {
    seedEntries(3);
    overrideList({ when: pageIs(0), fail: true });
    const user = renderFeesPageOnCashbook();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });

    await user.click(retryButton);
    await waitFor(() => expect(listRequestCount(0)).toBe(2));

    expect(await screen.findByRole('button', { name: '다시 시도' })).toBe(retryButton);
    expect(retryButton).toHaveFocus();
  });

  it('2쪽으로 옮긴 직후 실패하면 첫 페이지로가 생기고, 누르면 1쪽으로 돌아간다', async () => {
    seedEntries(25);
    overrideList({ when: pageIs(1), fail: true });
    const user = renderPanel();
    await screen.findByText('1 / 2');
    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(await screen.findByText('장부를 불러오지 못했어요.')).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_SEMESTER)).not.toBeInTheDocument();
    const requestCountBeforeFirstPage = listRequests.length;
    await user.click(screen.getByRole('button', { name: '첫 페이지로' }));

    expect(await screen.findByText('1 / 2')).toBeInTheDocument();
    await waitFor(() => expect(listRequests.slice(requestCountBeforeFirstPage).some(pageIs(0))).toBe(true));
  });

  it('2쪽 실패 뒤 다시 받는 동안에는 1쪽 자리 채움 목록·푸터 없이 실패 안내와 첫 페이지로를 두고, 다시 실패하면 같은 버튼이 다시 시도로 돌아온다', async () => {
    seedEntries(25);
    overrideList({ when: pageIs(1), fail: true });
    const user = renderPanel();
    await screen.findByText('1 / 2');
    await user.click(screen.getByRole('button', { name: '다음' }));
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });

    const gate = createGate();
    overrideList({ when: pageIs(1), gate: gate.opened, fail: true });
    await user.click(retryButton);

    // 다시 받는 중 판정에서 자리 채움 항(isPlaceholderData)을 빼면 여기서 1쪽 목록이 다시 그려져 이 버튼이 사라진다.
    expect(await screen.findByRole('button', { name: '다시 불러오는 중' })).toBe(retryButton);
    expect(screen.queryByText('항목 25')).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation', { name: '장부 페이지' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '첫 페이지로' })).not.toHaveAttribute('aria-disabled');

    gate.open();
    expect(await screen.findByRole('button', { name: '다시 시도' })).toBe(retryButton);
    expect(retryButton).toHaveFocus();
  });

  it('실패한 쪽으로 다시 옮겨 오면 다시 받는 중이 아니라 이전 쪽을 흐리게 두고 푸터를 잠근다', async () => {
    seedEntries(25);
    overrideList({ when: pageIs(1), fail: true });
    const user = renderPanel();
    await screen.findByText('1 / 2');
    await user.click(screen.getByRole('button', { name: '다음' }));
    await user.click(await screen.findByRole('button', { name: '첫 페이지로' }));
    await screen.findByText('1 / 2');
    await waitForPagerReady();

    const gate = createGate();
    overrideList({ when: pageIs(1), gate: gate.opened, fail: true });
    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(screen.getByText('항목 25')).toBeInTheDocument();
    expect(screen.getByRole('list')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: '다음' })).toHaveAttribute('aria-disabled', 'true');
    expect(screen.queryByRole('button', { name: '다시 불러오는 중' })).not.toBeInTheDocument();

    gate.open();
    expect(await screen.findByText('장부를 불러오지 못했어요.')).toBeInTheDocument();
  });
});

describe('금전출납부 패널 — 쪽 이동 중 상태(#1762)', () => {
  it('처음 가는 쪽을 받는 동안 이전 쪽을 흐리게 두고, 초점을 목록 첫머리(표지)로 옮긴 채 이전·다음을 잠근다(#1581)', async () => {
    seedEntries(41);
    const gate = createGate();
    overrideList({ when: pageIs(1), gate: gate.opened });
    const user = renderPanel();
    await screen.findByText('1 / 3');
    const nextButton = screen.getByRole('button', { name: '다음' });
    await user.click(nextButton);

    expect(screen.getByText('항목 41')).toBeInTheDocument();
    expect(screen.getByRole('list')).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByRole('button', { name: '다음' })).toBe(nextButton);
    expect(screen.getByRole('list').closest('[data-pagination-anchor]')).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
    expect(nextButton).toHaveAttribute('aria-disabled', 'true');
    // 받는 중 잠김은 겉모습을 바꾸지 않는다 — 끝 쪽 흐림(opacity-40)은 조건부 클래스로만 건다.
    expect(nextButton).not.toHaveClass('opacity-40');
    expect(screen.getByRole('button', { name: '이전' })).toHaveAttribute('aria-disabled', 'true');
    // 잠긴 동안 또 누르면 한 쪽을 건너뛴다 — 무시돼야 3쪽 요청이 나가지 않고 2쪽에 닿는다.
    await user.click(nextButton);

    gate.open();
    expect(await screen.findByText('2 / 3')).toBeInTheDocument();
    expect(listRequestCount(2)).toBe(0);
    expect(screen.getByRole('list')).not.toHaveAttribute('aria-busy');
  });

  it('받는 동안 이전을 눌러도 무시한다 — 응답이 오면 새 쪽(3 / 3)이 보인다', async () => {
    seedEntries(41);
    const user = renderPanel();
    await screen.findByText('1 / 3');
    await user.click(screen.getByRole('button', { name: '다음' }));
    await screen.findByText('2 / 3');
    await waitForPagerReady();

    const gate = createGate();
    overrideList({ when: pageIs(2), gate: gate.opened });
    await user.click(screen.getByRole('button', { name: '다음' }));
    await user.click(screen.getByRole('button', { name: '이전' }));
    expect(screen.getByText('2 / 3')).toBeInTheDocument();

    gate.open();
    expect(await screen.findByText('3 / 3')).toBeInTheDocument();
  });

  it('마지막 쪽에 닿으면 다음은 disabled 가 아니라 aria-disabled 이고 눌러도 옮기지 않는다 — 닿을 때 초점은 목록 첫머리(표지)로 간다(#1581)', async () => {
    seedEntries(25);
    const user = renderPanel();
    await goToSecondPage(user);
    const nextButton = screen.getByRole('button', { name: '다음' });

    expect(nextButton).toHaveAttribute('aria-disabled', 'true');
    expect(nextButton).not.toBeDisabled();
    expect(screen.getByRole('list').closest('[data-pagination-anchor]')).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
    await user.click(nextButton);
    // 눌린 것으로 처리되면 같은 렌더에서 새 page 키의 자리 채움이 걸려 목록이 aria-busy 가 된다.
    expect(screen.getByRole('list')).not.toHaveAttribute('aria-busy');
    expect(screen.getByText('2 / 2')).toBeInTheDocument();

    // 첫 쪽의 '이전'도 끝 쪽이라 disabled 가 아니라 aria-disabled — 눌러 1쪽에 닿으면 초점은 목록 첫머리로 가고 body 로 빠지지 않는다.
    const previousButton = screen.getByRole('button', { name: '이전' });
    await user.click(previousButton);
    expect(await screen.findByText('1 / 2')).toBeInTheDocument();
    expect(previousButton).toHaveAttribute('aria-disabled', 'true');
    expect(previousButton).not.toBeDisabled();
    expect(screen.getByRole('list').closest('[data-pagination-anchor]')).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
  });

  it('이전·다음은 장부 페이지 내비게이션 안에 있고, 쪽 표시는 바뀔 때 읽히는 알림 영역이다', async () => {
    seedEntries(25);
    renderPanel();
    const indicator = await screen.findByText('1 / 2');
    const pager = screen.getByRole('navigation', { name: '장부 페이지' });

    expect(within(pager).getByRole('button', { name: '이전' })).toBeInTheDocument();
    expect(within(pager).getByRole('button', { name: '다음' })).toBeInTheDocument();
    expect(indicator).toHaveAttribute('aria-live', 'polite');
    expect(indicator).toHaveAttribute('aria-atomic', 'true');
  });

  it('필터를 바꾸는 동안 이전 목록·푸터를 흐리게 두고 목록에 aria-busy 를 단다', async () => {
    seedEntries(25);
    const gate = createGate();
    overrideList({ when: (query) => query.get('categoryCode') === 'DINING', gate: gate.opened });
    const user = renderPanel();
    await screen.findByText('1 / 2');
    await user.selectOptions(screen.getByLabelText('카테고리 필터'), 'DINING');

    const list = screen.getByRole('list');
    expect(list).toHaveAttribute('aria-busy', 'true');
    expect(within(list).getByText('항목 25')).toBeInTheDocument();
    // 흐림은 목록과 푸터를 함께 감싼 영역에 건다 — 이전 조건의 '총 25건'을 새 결과로 읽지 않게(#906).
    expect(screen.getByText('총 25건').closest('.opacity-60')).not.toBeNull();

    gate.open();
    expect(await screen.findByText(NO_MATCH_SEMESTER)).toBeInTheDocument();
  });

  it('보정으로 떠난 쪽의 옛 빈 캐시로 돌아가 다시 받는 동안 빈 안내 대신 로딩을 보인다(#1762 댓글)', async () => {
    seedEntries(21, { source: 'MANUAL', bankTransactionId: null });
    const user = renderPanel();
    await goToSecondPage(user);
    await user.click(screen.getByRole('button', { name: '삭제' }));
    await user.click(within(screen.getByRole('dialog')).getByRole('button', { name: '삭제' }));
    expect(await screen.findByText('1 / 1')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '지출 등록' }));
    const dialog = await screen.findByRole('dialog');
    await user.clear(within(dialog).getByLabelText('금액(원)'));
    await user.type(within(dialog).getByLabelText('금액(원)'), '5000');
    await user.type(within(dialog).getByLabelText('설명'), '지난 지출');
    fireEvent.change(within(dialog).getByLabelText('거래일'), { target: { value: SEMESTER_START } });
    await user.click(within(dialog).getByRole('button', { name: '등록' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await screen.findByText('1 / 2')).toBeInTheDocument();
    await waitForPagerReady();

    // 2쪽 키에는 보정 때 받은 옛 응답(content: [])이 무효 표시된 채 남아 있다.
    const gate = createGate();
    overrideList({ when: pageIs(1), gate: gate.opened });
    await user.click(screen.getByRole('button', { name: '다음' }));

    expect(screen.queryByText(EMPTY_SEMESTER)).not.toBeInTheDocument();
    expect(screen.getByRole('status', { name: '장부 불러오는 중' })).toBeInTheDocument();

    gate.open();
    expect(await screen.findByText('2 / 2')).toBeInTheDocument();
    expect(screen.getByText('지난 지출')).toBeInTheDocument();
  });
});

describe('금전출납부 패널 — 합계 카드(#1762)', () => {
  it('합계를 받는 동안에는 0원 대신 — 를 보이고, 받으면 금액을 보인다', async () => {
    seedEntries(3);
    const gate = createGate();
    server.use(
      http.get(`${CASHBOOK_URL}/summary`, async () => {
        await gate.opened;
        return json({ totalIncome: 0, totalExpense: 0, bookBalance: 0 });
      }),
    );
    renderPanel();
    await screen.findByText('총 3건');

    expect(screen.getAllByText('—')).toHaveLength(4);
    expect(screen.queryByText('0원')).not.toBeInTheDocument();

    gate.open();
    await waitFor(() => expect(screen.getAllByText('0원')).toHaveLength(4));
  });

  it('합계 조회가 실패하면 0원 대신 — 를 보인다', async () => {
    seedEntries(3);
    server.use(http.get(`${CASHBOOK_URL}/summary`, () => failure()));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    renderPanel(queryClient);
    await screen.findByText('총 3건');
    // 요청이 나간 것만으로는 로딩과 실패가 가려지지 않는다 — 합계 쿼리가 실제로 실패 상태가 된 뒤 본다.
    await waitFor(() => expect(queryClient.getQueryState(cashbookQueryKeys.summary(CLUB_ID, { from: SEMESTER_START }))?.status).toBe('error'));

    expect(screen.getAllByText('—')).toHaveLength(4);
    expect(screen.queryByText('0원')).not.toBeInTheDocument();
  });

  it('목록과 합계가 함께 실패한 뒤 다시 시도하면 합계도 다시 받아 금액을 보인다', async () => {
    seedEntries(3);
    overrideList({ when: pageIs(0), fail: true });
    server.use(http.get(`${CASHBOOK_URL}/summary`, () => failure()));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const user = renderPanel(queryClient);
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    await waitFor(() => expect(queryClient.getQueryState(cashbookQueryKeys.summary(CLUB_ID, { from: SEMESTER_START }))?.status).toBe('error'));

    server.resetHandlers();
    await user.click(retryButton);

    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    await waitFor(() => expect(screen.getAllByText('0원')).toHaveLength(4));
  });

  it('합계만 받은 채 목록이 실패하면 다시 시도는 목록만 다시 부르고 합계는 다시 부르지 않는다', async () => {
    seedEntries(3);
    overrideList({ when: pageIs(0), fail: true });
    const user = renderPanel();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    await waitFor(() => expect(screen.getAllByText('0원')).toHaveLength(4));
    const summaryRequestCount = summaryRequests.length;

    server.resetHandlers();
    await user.click(retryButton);

    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    expect(summaryRequests).toHaveLength(summaryRequestCount);
  });
});

describe('금전출납부 패널 — 이번 학기 기본 보기와 이월', () => {
  // 이 묶음의 가짜 서버는 목록과 합계를 같은 항목에서 같은 조건으로 만든다 — 네 칸의 셈이 어긋나면 드러난다.
  const matching = (query: URLSearchParams) =>
    serverEntries.filter(
      (entry) =>
        (!query.has('from') || entry.transactionDate >= (query.get('from') ?? '')) &&
        (!query.has('to') || entry.transactionDate <= (query.get('to') ?? '')) &&
        (!query.has('entryType') || entry.entryType === query.get('entryType')) &&
        (!query.has('categoryCode') || entry.categoryCode === query.get('categoryCode')) &&
        (!query.has('keyword') || entry.description.includes(query.get('keyword') ?? '')) &&
        (query.get('hideExcluded') !== 'true' || !entry.excluded),
    );
  const answerList = (query: URLSearchParams) => {
    const matched = matching(query).sort((left, right) => right.transactionDate.localeCompare(left.transactionDate));
    const page = Number(query.get('page'));
    const size = Number(query.get('size'));
    return json({
      content: matched.slice(page * size, (page + 1) * size),
      page,
      size,
      totalElements: matched.length,
      totalPages: Math.ceil(matched.length / size),
      hasNext: (page + 1) * size < matched.length,
    });
  };
  // 서버의 합계는 늘 제외 항목을 뺀다.
  const answerSummary = (query: URLSearchParams) => {
    const totalOf = (entryType: CashbookEntry['entryType']) =>
      matching(query)
        .filter((entry) => !entry.excluded && entry.entryType === entryType)
        .reduce((total, entry) => total + entry.amount, 0);
    return json({
      totalIncome: totalOf('INCOME'),
      totalExpense: totalOf('EXPENSE'),
      bookBalance: totalOf('INCOME') - totalOf('EXPENSE'),
    });
  };

  type Answer = () => Response | Promise<Response>;
  // 요청마다 읽는다 — 테스트가 도중에 바꾸거나 undefined 로 되돌리면 그때부터 그대로 답한다.
  let listAnswer: Answer | undefined;
  let semesterSummaryAnswer: Answer | undefined;
  let carryoverAnswer: Answer | undefined;
  const isCarryover = (query: URLSearchParams) => query.get('to') === DAY_BEFORE;
  const carryoverRequests = () => summaryRequests.filter(isCarryover);
  const conditionsOf = (query: URLSearchParams | undefined) => Object.fromEntries(query ?? []);

  beforeEach(() => {
    listAnswer = undefined;
    semesterSummaryAnswer = undefined;
    carryoverAnswer = undefined;
    server.use(
      http.get(CASHBOOK_URL, ({ request }) => {
        const query = new URL(request.url).searchParams;
        listRequests.push(query);
        return listAnswer ? listAnswer() : answerList(query);
      }),
      http.get(`${CASHBOOK_URL}/summary`, ({ request }) => {
        const query = new URL(request.url).searchParams;
        summaryRequests.push(query);
        const answer = isCarryover(query) ? carryoverAnswer : semesterSummaryAnswer;
        return answer ? answer() : answerSummary(query);
      }),
    );
    // 이월 412,000 · 이번 학기 수입 1,020,000 · 지출 645,500. 학기 경계의 두 날과 제외 항목을 넣는다.
    serverEntries = [
      buildEntry(1, { entryType: 'INCOME', amount: 300000, transactionDate: '2025-10-02' }),
      buildEntry(2, { amount: 88000, transactionDate: '2026-03-05' }),
      buildEntry(3, { entryType: 'INCOME', amount: 200000, transactionDate: DAY_BEFORE }),
      buildEntry(4, { amount: 70000, transactionDate: '2026-05-05', excluded: true }),
      buildEntry(5, { entryType: 'INCOME', amount: 1000000, transactionDate: SEMESTER_START }),
      buildEntry(6, { entryType: 'INCOME', amount: 20000, transactionDate: '2026-12-22' }),
      buildEntry(7, { amount: 645500, transactionDate: '2026-12-27', categoryCode: 'MT', description: '숙소 예약금' }),
      buildEntry(8, { amount: 50000, transactionDate: '2026-10-01', excluded: true }),
    ];
  });

  const CARD_LABELS = ['지난 학기까지 이월', '이번 학기 수입', '이번 학기 지출', '총수입', '총지출', '장부 잔액'];
  /** 지금 보이는 칸의 이름과 금액. */
  const cards = () =>
    Object.fromEntries(
      CARD_LABELS.flatMap((label) => {
        const name = screen.queryByText(label);
        return name ? [[label, name.nextElementSibling?.textContent]] : [];
      }),
    );
  const FOUR_CARDS = {
    '지난 학기까지 이월': '412,000원',
    '이번 학기 수입': '1,020,000원',
    '이번 학기 지출': '645,500원',
    '장부 잔액': '786,500원',
  };
  const seesCards = (expected: Record<string, string>) => waitFor(() => expect(cards()).toEqual(expected));
  const startDate = () => screen.getByLabelText('시작일');
  const endDate = () => screen.getByLabelText('종료일');
  const changeDate = (input: HTMLElement, value: string) => fireEvent.change(input, { target: { value } });
  const showAllButton = () => screen.queryByRole('button', { name: '전체 기간 보기' });
  const showSemesterButton = () => screen.queryByRole('button', { name: '이번 학기로' });

  it('처음엔 from=학기 시작일, 네 칸이고 잔액 = 이월 + 수입 − 지출', async () => {
    const user = renderPanel();

    await seesCards(FOUR_CARDS);
    expect(await screen.findByText('총 4건')).toBeInTheDocument();
    expect(listRequests.map(conditionsOf)).toEqual([{ page: '0', size: '20', from: SEMESTER_START }]);
    expect(summaryRequests.map(conditionsOf)).toEqual(
      expect.arrayContaining([{ from: SEMESTER_START }, { to: DAY_BEFORE }]),
    );
    expect(summaryRequests).toHaveLength(2);
    expect(screen.getByText('이번 학기')).toBeInTheDocument();
    expect(screen.getByText('2026학년도 2학기 · 2026.09.01부터')).toBeInTheDocument();
    expect(startDate()).toHaveValue(SEMESTER_START);
    expect(endDate()).toHaveValue('');
    expect(showAllButton()).toBeInTheDocument();
    expect(showSemesterButton()).not.toBeInTheDocument();

    // 잔액은 전체 기간의 장부 잔액과 같다.
    await user.click(screen.getByRole('button', { name: '전체 기간 보기' }));
    await seesCards({ 총수입: '1,520,000원', 총지출: '733,500원', '장부 잔액': '786,500원' });
  });

  it.each<{ name: string; apply: (user: UserEvent) => unknown; clear: (user: UserEvent) => unknown; cards: Record<string, string> }>([
    {
      name: '종류',
      apply: (user) => user.click(screen.getByRole('button', { name: '지출' })),
      clear: (user) => user.click(screen.getByRole('button', { name: '전체' })),
      cards: { 총수입: '0원', 총지출: '645,500원', '장부 잔액': '-645,500원' },
    },
    {
      name: '분류',
      apply: (user) => user.selectOptions(screen.getByLabelText('카테고리 필터'), 'MT'),
      clear: (user) => user.selectOptions(screen.getByLabelText('카테고리 필터'), 'ALL'),
      cards: { 총수입: '0원', 총지출: '645,500원', '장부 잔액': '-645,500원' },
    },
    {
      name: '검색어',
      apply: (user) => user.type(screen.getByLabelText('장부 검색'), '숙소'),
      clear: (user) => user.clear(screen.getByLabelText('장부 검색')),
      cards: { 총수입: '0원', 총지출: '645,500원', '장부 잔액': '-645,500원' },
    },
    {
      name: '종료일',
      apply: () => changeDate(endDate(), '2026-12-31'),
      clear: () => changeDate(endDate(), ''),
      cards: { 총수입: '1,020,000원', 총지출: '645,500원', '장부 잔액': '374,500원' },
    },
  ])('$name 조건이 있으면 세 칸이고 이월을 부르지 않으며, 비우면 네 칸으로 돌아온다', async (filterCase) => {
    const user = renderPanel();
    await seesCards(FOUR_CARDS);

    await filterCase.apply(user);
    await seesCards(filterCase.cards);
    // 장부를 고치면 켜져 있는 조회를 모두 다시 받는다 — 이월은 꺼져 있어야 한다.
    const summaryRequestCount = summaryRequests.length;
    await user.click(within(screen.getByText('숙소 예약금').closest('li')!).getByRole('button', { name: '제외' }));
    await waitFor(() => expect(summaryRequests.length).toBeGreaterThan(summaryRequestCount));
    expect(carryoverRequests()).toHaveLength(1);

    await filterCase.clear(user);
    await seesCards({ ...FOUR_CARDS, '이번 학기 지출': '0원', '장부 잔액': '1,432,000원' });
  });

  it('검색 칸에 빈칸만 있으면 네 칸을 유지한다', async () => {
    const user = renderPanel();
    await seesCards(FOUR_CARDS);
    await user.type(screen.getByLabelText('장부 검색'), ' ');
    expect(cards()).toEqual(FOUR_CARDS);
  });

  it('제외 항목 숨기기를 켜도 네 칸이고 합계를 다시 부르지 않는다', async () => {
    const user = renderPanel();
    await seesCards(FOUR_CARDS);
    // 새 합계를 받으면 옛 이월과 섞인다 — 부르면 드러나게 다른 금액으로 답한다.
    semesterSummaryAnswer = () => json({ totalIncome: 1, totalExpense: 1, bookBalance: 0 });
    await user.click(screen.getByRole('button', { name: '제외 항목 숨기기' }));

    expect(cards()).toEqual(FOUR_CARDS);
    expect(await screen.findByText('총 3건')).toBeInTheDocument();
    expect(cards()).toEqual(FOUR_CARDS);
    expect(summaryRequests).toHaveLength(2);
    expect(summaryRequests.some((query) => query.has('hideExcluded'))).toBe(false);
  });

  it.each<[string, Answer]>([
    ['500 이면', failure],
    ['받는 중이면', () => new Promise<Response>(() => {})],
  ])('이월만 %s 이월·잔액이 "—"', async (_label, answer) => {
    carryoverAnswer = answer;
    renderPanel();

    await screen.findByText('총 4건');
    await seesCards({ ...FOUR_CARDS, '지난 학기까지 이월': '—', '장부 잔액': '—' });
    expect(screen.queryByText('0원')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '다시 시도' })).not.toBeInTheDocument();
  });

  it('이번 학기 합계만 실패하면 이월은 보이고 잔액은 "—"', async () => {
    semesterSummaryAnswer = failure;
    renderPanel();

    await seesCards({ '지난 학기까지 이월': '412,000원', '이번 학기 수입': '—', '이번 학기 지출': '—', '장부 잔액': '—' });
  });

  // 다시 받기가 실패하면 옛 금액이 남는다 — 새 금액과 섞어 셈하지 않는다.
  it.each<{ name: string; fail: () => void; expected: Record<string, string> }>([
    {
      name: '이월',
      fail: () => {
        carryoverAnswer = failure;
      },
      expected: { ...FOUR_CARDS, '지난 학기까지 이월': '—', '이번 학기 지출': '0원', '장부 잔액': '—' },
    },
    {
      name: '이번 학기 합계',
      fail: () => {
        semesterSummaryAnswer = failure;
      },
      expected: { ...FOUR_CARDS, '장부 잔액': '—' },
    },
  ])('한 번 받은 뒤 $name 다시 받기가 실패하면 잔액이 "—"', async ({ fail, expected }) => {
    const user = renderPanel();
    await seesCards(FOUR_CARDS);
    fail();
    await user.click(within(screen.getByText('숙소 예약금').closest('li')!).getByRole('button', { name: '제외' }));

    await seesCards(expected);
  });

  it('목록과 이월이 함께 실패하면 다시 시도가 둘 다 부른다', async () => {
    listAnswer = failure;
    carryoverAnswer = failure;
    const user = renderPanel();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    await seesCards({ ...FOUR_CARDS, '지난 학기까지 이월': '—', '장부 잔액': '—' });

    listAnswer = undefined;
    carryoverAnswer = undefined;
    await user.click(retryButton);

    expect(await screen.findByText('총 4건')).toBeInTheDocument();
    await seesCards(FOUR_CARDS);
    expect(carryoverRequests()).toHaveLength(2);
    // 받은 이번 학기 합계는 다시 부르지 않는다.
    expect(summaryRequests).toHaveLength(3);
  });

  it('이월을 받았으면 목록 다시 시도가 이월을 다시 부르지 않는다', async () => {
    listAnswer = failure;
    const user = renderPanel();
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    await seesCards(FOUR_CARDS);

    listAnswer = undefined;
    await user.click(retryButton);

    expect(await screen.findByText('총 4건')).toBeInTheDocument();
    expect(summaryRequests).toHaveLength(2);
  });

  it('이월이 실패했어도 세 칸에서는 다시 시도가 이월을 부르지 않는다', async () => {
    carryoverAnswer = failure;
    const user = renderPanel();
    await screen.findByText('총 4건');
    await seesCards({ ...FOUR_CARDS, '지난 학기까지 이월': '—', '장부 잔액': '—' });

    listAnswer = failure;
    await user.click(screen.getByRole('button', { name: '지출' }));
    const retryButton = await screen.findByRole('button', { name: '다시 시도' });
    listAnswer = undefined;
    await user.click(retryButton);

    expect(await screen.findByText('총 2건')).toBeInTheDocument();
    expect(carryoverRequests()).toHaveLength(1);
  });

  it('시작일을 임의로 고르면 세 칸이고 두 버튼이 모두 보인다', async () => {
    renderPanel();
    await seesCards(FOUR_CARDS);
    changeDate(startDate(), '2026-10-01');

    await seesCards({ 총수입: '20,000원', 총지출: '645,500원', '장부 잔액': '-625,500원' });
    expect(showAllButton()).toBeInTheDocument();
    expect(showSemesterButton()).toBeInTheDocument();
    expect(screen.queryByText('이번 학기')).not.toBeInTheDocument();
    expect(screen.queryByText('전체 기간')).not.toBeInTheDocument();
  });

  it('[전체 기간 보기]는 두 날짜를 비우고 [이번 학기로]는 시작일만 채운다', async () => {
    const user = renderFeesPageOnCashbook();
    const pageHeading = screen.getByRole('heading', { level: 1, name: '회비 관리' });
    await seesCards(FOUR_CARDS);
    changeDate(startDate(), '2026-10-01');
    changeDate(endDate(), '2026-12-31');

    await user.click(screen.getByRole('button', { name: '전체 기간 보기' }));
    expect(startDate()).toHaveValue('');
    expect(endDate()).toHaveValue('');
    expect(screen.getByText('전체 기간')).toBeInTheDocument();
    expect(showAllButton()).not.toBeInTheDocument();
    expect(pageHeading).toHaveFocus();
    expect(await screen.findByText('총 8건')).toBeInTheDocument();
    expect(conditionsOf(lastListRequest())).toEqual({ page: '0', size: '20' });

    changeDate(endDate(), '2026-12-31');
    await user.click(screen.getByRole('button', { name: '이번 학기로' }));
    expect(startDate()).toHaveValue(SEMESTER_START);
    expect(endDate()).toHaveValue('');
    expect(screen.getByText('이번 학기')).toBeInTheDocument();
    expect(showSemesterButton()).not.toBeInTheDocument();
    expect(pageHeading).toHaveFocus();
    await seesCards(FOUR_CARDS);
  });

  it('2쪽에서 두 버튼을 누르면 1쪽으로 가고, 옛 쪽 번호로는 부르지 않는다', async () => {
    serverEntries = Array.from({ length: 45 }, (_, index) =>
      buildEntry(index + 1, { transactionDate: index < 25 ? '2026-10-01' : '2026-05-01' }),
    );
    const user = renderPanel();
    await goToSecondPage(user);
    listRequests = [];
    await user.click(screen.getByRole('button', { name: '전체 기간 보기' }));
    await screen.findByText('1 / 3');
    expect(listRequests.map(conditionsOf)).toEqual([{ page: '0', size: '20' }]);

    await waitForPagerReady();
    await user.click(screen.getByRole('button', { name: '다음' }));
    await screen.findByText('2 / 3');
    listRequests = [];
    await user.click(screen.getByRole('button', { name: '이번 학기로' }));
    await screen.findByText('1 / 2');
    expect(listRequests.map(conditionsOf)).toEqual([{ page: '0', size: '20', from: SEMESTER_START }]);
  });

  it('이번 학기 내역이 없으면 "이번 학기에 적은 내역이 아직 없어요."', async () => {
    serverEntries = serverEntries.filter((entry) => entry.transactionDate < SEMESTER_START);
    const user = renderPanel();

    const emptyBox = (await screen.findByText(EMPTY_SEMESTER)).parentElement!;
    expect(screen.queryByText('장부 항목이 없습니다.')).not.toBeInTheDocument();
    await seesCards({ '지난 학기까지 이월': '412,000원', '이번 학기 수입': '0원', '이번 학기 지출': '0원', '장부 잔액': '412,000원' });

    await user.click(within(emptyBox).getByRole('button', { name: '전체 기간 보기' }));
    expect(await screen.findByText('총 4건')).toBeInTheDocument();
  });

  it.each<{ name: string; applyFilter: (user: UserEvent) => Promise<unknown>; conditions: Record<string, string> }>([
    {
      name: '종류',
      applyFilter: (user) => user.click(screen.getByRole('button', { name: '수입' })),
      conditions: { entryType: 'INCOME' },
    },
    {
      name: '분류',
      applyFilter: (user) => user.selectOptions(screen.getByLabelText('카테고리 필터'), 'DINING'),
      conditions: { categoryCode: 'DINING' },
    },
    {
      name: '검색어',
      applyFilter: (user) => user.type(screen.getByLabelText('장부 검색'), '버스'),
      conditions: { keyword: '버스' },
    },
    {
      name: '제외 항목 숨기기',
      applyFilter: (user) => user.click(screen.getByRole('button', { name: '제외 항목 숨기기' })),
      conditions: { hideExcluded: 'true' },
    },
  ])('이번 학기에서 $name 조건으로 비었으면 조건에 맞는 내역이 없다고 하고, [전체 기간 보기]는 그 조건을 남긴다', async ({ applyFilter, conditions }) => {
    serverEntries = serverEntries.filter((entry) => entry.id === 8);
    const user = renderPanel();
    await screen.findByText('총 1건');
    await applyFilter(user);

    const emptyBox = (await screen.findByText(NO_MATCH_SEMESTER)).parentElement!;
    expect(screen.queryByText(EMPTY_SEMESTER)).not.toBeInTheDocument();
    expect(screen.queryByText('장부 항목이 없습니다.')).not.toBeInTheDocument();

    await user.click(within(emptyBox).getByRole('button', { name: '전체 기간 보기' }));
    expect(screen.getByText('전체 기간')).toBeInTheDocument();
    await waitFor(() => expect(conditionsOf(lastListRequest())).toEqual({ page: '0', size: '20', ...conditions }));
  });

  describe('지난 학기 날짜로 저장한 뒤', () => {
    const MOVED_TOAST = '저장했어요. 이번 학기 이전 날짜라 전체 기간으로 바꿨어요.';
    const dialogClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    async function registerExpense(user: UserEvent, date: string) {
      await user.click(screen.getByRole('button', { name: '지출 등록' }));
      const dialog = await screen.findByRole('dialog');
      await user.clear(within(dialog).getByLabelText('금액(원)'));
      await user.type(within(dialog).getByLabelText('금액(원)'), '5000');
      await user.type(within(dialog).getByLabelText('설명'), '새 지출');
      changeDate(within(dialog).getByLabelText('거래일'), date);
      await user.click(within(dialog).getByRole('button', { name: '등록' }));
      await dialogClosed();
    }

    async function editEntry(user: UserEvent, description: string, change: (dialog: HTMLElement) => unknown) {
      const editButton = within(screen.getByText(description).closest('li')!).getByRole('button', { name: '수정' });
      await user.click(editButton);
      const dialog = await screen.findByRole('dialog');
      await change(dialog);
      await user.click(within(dialog).getByRole('button', { name: '수정' }));
      await dialogClosed();
      return editButton;
    }

    beforeEach(() => {
      serverEntries = serverEntries.map((entry) => ({ ...entry, source: 'MANUAL' }));
    });

    it('등록하면 전체 기간으로 바꾸고 저장했다고 알린다 — 종류 조건은 남고 포커스는 누른 버튼으로', async () => {
      const user = renderFeesPageOnCashbook();
      await user.click(screen.getByRole('button', { name: '지출' }));
      await screen.findByText('총 2건');

      await registerExpense(user, '2026-08-30');

      expect(await screen.findByText('새 지출')).toBeInTheDocument();
      expect(screen.getByText('전체 기간')).toBeInTheDocument();
      expect(startDate()).toHaveValue('');
      expect(endDate()).toHaveValue('');
      expect(conditionsOf(lastListRequest())).toEqual({ page: '0', size: '20', entryType: 'EXPENSE' });
      expect(mockAddToast.mock.calls).toEqual([[MOVED_TOAST]]);
      await waitFor(() => expect(screen.getByRole('button', { name: '지출 등록' })).toHaveFocus());
    });

    it('2쪽에서 거래일을 지난 학기로 고치면 전체 기간 1쪽으로 가고 포커스는 화면 제목으로', async () => {
      serverEntries = Array.from({ length: 25 }, (_, index) =>
        buildEntry(index + 1, { source: 'MANUAL', transactionDate: `2026-10-${String(index + 1).padStart(2, '0')}` }),
      );
      const user = renderFeesPageOnCashbook();
      await goToSecondPage(user);

      await editEntry(user, '항목 3', (dialog) => changeDate(within(dialog).getByLabelText('거래일'), DAY_BEFORE));

      expect(await screen.findByText('1 / 2')).toBeInTheDocument();
      expect(conditionsOf(lastListRequest())).toEqual({ page: '0', size: '20' });
      expect(mockAddToast.mock.calls).toEqual([[MOVED_TOAST]]);
      // 고친 행은 2쪽에 있다 — 눌렀던 버튼은 없다.
      await waitFor(() => expect(screen.queryByText('항목 3')).not.toBeInTheDocument());
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: '회비 관리' })).toHaveFocus());
    });

    it('다시 받기가 실패해 옛 행이 남아 있어도 포커스는 화면 제목으로 간다', async () => {
      const user = renderFeesPageOnCashbook();
      await screen.findByText('총 4건');
      // 이번 학기 목록만 실패한다 — 저장 뒤에도 옛 목록이 남는다.
      server.use(
        http.get(CASHBOOK_URL, ({ request }) => {
          const query = new URL(request.url).searchParams;
          return query.has('from') ? failure() : answerList(query);
        }),
      );

      await editEntry(user, '숙소 예약금', (dialog) => changeDate(within(dialog).getByLabelText('거래일'), DAY_BEFORE));

      expect(await screen.findByText('총 8건')).toBeInTheDocument();
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: '회비 관리' })).toHaveFocus());
    });

    it('분류를 고쳐 거른 목록에서 행이 빠져도 포커스가 화면 제목으로 간다', async () => {
      const user = renderFeesPageOnCashbook();
      await user.selectOptions(screen.getByLabelText('카테고리 필터'), 'MT');
      await screen.findByText('총 1건');

      await editEntry(user, '숙소 예약금', (dialog) =>
        user.selectOptions(within(dialog).getByLabelText('카테고리'), 'DINING'),
      );

      expect(await screen.findByText(NO_MATCH_SEMESTER)).toBeInTheDocument();
      expect(mockAddToast).not.toHaveBeenCalled();
      await waitFor(() => expect(screen.getByRole('heading', { level: 1, name: '회비 관리' })).toHaveFocus());
    });

    it('거래일이 이번 학기면 보기를 바꾸지 않고 포커스가 누른 수정 버튼으로 돌아간다', async () => {
      const user = renderFeesPageOnCashbook();
      await screen.findByText('총 4건');

      const editButton = await editEntry(user, '숙소 예약금', (dialog) =>
        changeDate(within(dialog).getByLabelText('거래일'), SEMESTER_START),
      );

      expect(startDate()).toHaveValue(SEMESTER_START);
      expect(mockAddToast).not.toHaveBeenCalled();
      await waitFor(() => expect(editButton).toHaveFocus());
    });

    it.each<[string, () => void, string, string]>([
      ['직접 고른 기간', () => changeDate(startDate(), '2026-10-01'), '2026-10-01', ''],
      ['종료일을 고른 이번 학기', () => changeDate(endDate(), '2026-12-31'), SEMESTER_START, '2026-12-31'],
      ['전체 기간', () => changeDate(startDate(), ''), '', ''],
    ])('%s을 보던 중이면 지난 학기 날짜로 등록해도 그대로 둔다', async (_label, pickPeriod, from, to) => {
      const user = renderPanel();
      await screen.findByText('총 4건');
      pickPeriod();

      await registerExpense(user, '2026-08-30');

      expect(startDate()).toHaveValue(from);
      expect(endDate()).toHaveValue(to);
      expect(mockAddToast).not.toHaveBeenCalled();
    });
  });
});
