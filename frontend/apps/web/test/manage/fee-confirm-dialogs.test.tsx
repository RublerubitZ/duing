import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { BankTransaction, ClubMember, FeeAccount, FeeBill, FeePolicy, Payment } from '@duing/types';

const mockAddToast = vi.fn();
vi.mock('@/app/_components/toast/ToastProvider', () => ({ useToast: () => ({ addToast: mockAddToast }) }));
// 납부 기록 취소 창의 이탈 가드가 useRouter 컨텍스트를 요구한다 — 단독 렌더라 스텁한다.
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

import type { FeeTab } from '@/app/manage/clubs/[clubId]/fees/_lib/feeTabs';
import { ClubFeesPage } from '@/app/manage/clubs/[clubId]/fees/_pages/ClubFeesPage';

/** 회비 화면의 확인 창 여섯 — 닫는 길·초점·보내는 동안 잠금. 문구·성공·실패 처리의 자세한 검증은 화면별 기존 테스트가 맡는다. */
const CLUB_ID = 7;
const LEADER_URL = `*/leader/clubs/${CLUB_ID}`;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const noContent = () => new HttpResponse(null, { status: 204 });
const pageOf = (content: unknown[]) =>
  json({ content, page: 0, size: 20, totalElements: content.length, totalPages: content.length > 0 ? 1 : 0, hasNext: false });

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
const BILL: FeeBill = {
  id: 100,
  clubId: CLUB_ID,
  userId: 42,
  feePolicyId: 1,
  amount: 20000,
  billingPeriod: '2026-07',
  billingStartDate: '2026-07-01',
  billingEndDate: '2026-07-31',
  dueDate: '2026-07-31',
  status: 'PENDING',
  displayStatus: 'PENDING',
  paidAmount: 0,
  remainingAmount: 20000,
};
const PAYMENT: Payment = {
  id: 5,
  amount: 6000,
  method: 'CASH',
  paidAt: '2026-07-10T09:00:00Z',
  memo: null,
  status: 'ACTIVE',
  voidReason: null,
};
const POLICY: FeePolicy = {
  id: 1,
  name: '월 회비 정책',
  amount: 10000,
  billingType: 'MONTHLY',
  targetType: 'ALL_MEMBERS',
  active: true,
  autoIssue: false,
  issueDay: null,
  dueDay: null,
};
const ACCOUNT: FeeAccount = { bank: 'SHINHAN', accountNumber: '110-123-456789', accountHolder: '홍길동' };
const deposit = (id: number, over: Partial<BankTransaction> = {}): BankTransaction => ({
  id,
  transactionAt: '2026-07-01T00:00:00',
  amount: 30000,
  counterparty: null,
  transactionType: 'DEPOSIT',
  matchStatus: 'PENDING',
  matchedFeeBillId: null,
  candidates: [],
  matchedMemberName: null,
  matchedBillingPeriod: null,
  ...over,
});

let bills: FeeBill[] = [];
let payments: Payment[] = [];
let policies: FeePolicy[] = [];
let account: FeeAccount | null = null;
let pending: BankTransaction[] = [];
let matched: BankTransaction[] = [];
let isMatchingEnabled = true;
/** 보낸 변경 요청 — `메서드 /경로`와 본문. */
let sentRequests: { target: string; body: string }[] = [];
/** 변경 요청의 응답을 바꿔 끼운다 — 없으면 성공. */
let respondToChange: () => Response | void | Promise<Response | void> = () => {};

/** 요청을 적고, 성공이면 서버 상태를 바꾼 뒤 204 를 준다. */
const change = (applyChange: () => void) =>
  async ({ request }: { request: Request }) => {
    sentRequests.push({
      target: `${request.method} ${new URL(request.url).pathname.split(`/leader/clubs/${CLUB_ID}`)[1]}`,
      body: await request.text(),
    });
    const response = await respondToChange();
    if (response) return response;
    applyChange();
    return noContent();
  };

const server = setupServer(
  http.get(`${LEADER_URL}/fee-policies`, () => json(policies)),
  http.get(`${LEADER_URL}/fee-bills`, () => pageOf(bills)),
  http.get(`${LEADER_URL}/fee-bills/summary`, () =>
    json({
      totalBilled: 20000,
      totalPaid: 0,
      outstanding: 20000,
      collectionRate: 0,
      billCount: 1,
      pendingCount: 1,
      partialPaidCount: 0,
      overdueCount: 0,
      paidCount: 0,
    }),
  ),
  http.get(`${LEADER_URL}/fee-bills/100/payments`, () => json(payments)),
  http.get(`${LEADER_URL}/fee-account`, () =>
    account ? json(account) : HttpResponse.json({ ok: false, message: '없음', data: null }, { status: 404 }),
  ),
  http.get(`${LEADER_URL}/bank-matching`, () => json({ enabled: isMatchingEnabled })),
  http.get(`${LEADER_URL}/bank-transactions`, ({ request }) =>
    pageOf(new URL(request.url).searchParams.getAll('status').includes('PENDING') ? pending : matched),
  ),
  http.get(`*/clubs/${CLUB_ID}/members`, () => json([MEMBER])),
  http.delete(`${LEADER_URL}/fee-bills/100`, change(() => {
    bills = [{ ...BILL, status: 'CANCELLED', displayStatus: 'CANCELLED' }];
  })),
  http.post(`${LEADER_URL}/bank-transactions/501/ignore`, change(() => {
    pending = [];
  })),
  http.post(`${LEADER_URL}/bank-transactions/502/unmatch`, change(() => {
    matched = [];
  })),
  http.delete(`${LEADER_URL}/fee-account`, change(() => {
    account = null;
  })),
  http.delete(`${LEADER_URL}/fee-policies/1`, change(() => {
    policies = policies.filter((policy) => policy.id !== 1);
  })),
  http.post(`${LEADER_URL}/fee-bills/100/payments/5/void`, change(() => {
    payments = [{ ...PAYMENT, status: 'VOIDED' }];
  })),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  bills = [BILL];
  payments = [PAYMENT];
  policies = [POLICY, { ...POLICY, id: 2, name: '학기 회비 정책' }];
  account = ACCOUNT;
  pending = [deposit(501)];
  matched = [deposit(502, { matchStatus: 'AUTO_MATCHED', matchedMemberName: '김민지' })];
  isMatchingEnabled = true;
  sentRequests = [];
  respondToChange = () => {};
});
afterEach(() => {
  server.resetHandlers();
  mockAddToast.mockClear();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const pageHeading = () => screen.getByRole('heading', { level: 1, name: '회비 관리' });

type ConfirmCase = {
  tab: FeeTab;
  /** 여는 버튼에 닿기 전에 여는 창(납부 내역). */
  through?: string;
  trigger: string;
  title: string;
  cancel: string;
  confirm: string;
  request: string;
  done: string;
  /** 보낸 뒤 초점을 받을 구역 제목. */
  sectionHeading: () => HTMLElement;
};

const CANCEL_BILL: ConfirmCase = {
  tab: 'bill',
  trigger: '취소',
  title: '청구 취소',
  cancel: '닫기',
  confirm: '청구 취소',
  request: 'DELETE /fee-bills/100',
  done: '청구를 취소했습니다.',
  sectionHeading: pageHeading,
};
const VOID_PAYMENT: ConfirmCase = {
  tab: 'bill',
  through: '내역',
  trigger: '취소',
  title: '납부 기록 취소',
  cancel: '닫기',
  confirm: '기록 취소',
  request: 'POST /fee-bills/100/payments/5/void',
  done: '납부 기록을 취소했습니다.',
  sectionHeading: () => screen.getByText('납부 내역 · 김민지'),
};
const DELETE_POLICY: ConfirmCase = {
  tab: 'policy',
  trigger: '삭제',
  title: '회비 정책 삭제',
  cancel: '취소',
  confirm: '삭제',
  request: 'DELETE /fee-policies/1',
  done: '회비 정책을 삭제했습니다.',
  sectionHeading: pageHeading,
};
const DELETE_ACCOUNT: ConfirmCase = {
  tab: 'account',
  trigger: '삭제',
  title: '회비 계좌 삭제',
  cancel: '취소',
  confirm: '삭제',
  request: 'DELETE /fee-account',
  done: '회비 계좌를 삭제했습니다.',
  sectionHeading: pageHeading,
};
const CONFIRM_CASES: ConfirmCase[] = [
  CANCEL_BILL,
  {
    tab: 'bank',
    trigger: '무시',
    title: '거래 무시',
    cancel: '취소',
    confirm: '무시',
    request: 'POST /bank-transactions/501/ignore',
    done: '거래를 무시 처리했습니다.',
    sectionHeading: () => screen.getByRole('heading', { level: 2, name: '검토 대기' }),
  },
  {
    tab: 'bank',
    trigger: '매칭취소',
    title: '매칭 취소',
    cancel: '닫기',
    confirm: '매칭 취소',
    request: 'POST /bank-transactions/502/unmatch',
    done: '매칭을 취소했습니다.',
    sectionHeading: () => screen.getByRole('heading', { level: 2, name: '매칭 내역' }),
  },
  DELETE_ACCOUNT,
  DELETE_POLICY,
  VOID_PAYMENT,
];

async function openConfirm({ tab, through, trigger, title }: ConfirmCase) {
  const user = userEvent.setup();
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ClubFeesPage clubId={CLUB_ID} initialTab={tab} />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
  if (through) await user.click(await screen.findByRole('button', { name: through }));
  const triggerButton = (await screen.findAllByRole('button', { name: trigger }))[0]!;
  await user.click(triggerButton);
  return { user, triggerButton, dialog: await screen.findByRole('dialog', { name: title }) };
}

const pressOutside = async () => {
  // Radix 는 열린 다음 틱부터 바깥 누름을 듣는다 — 기다리지 않으면 막지 않아도 통과한다.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  fireEvent.pointerDown(document.body);
};

/** 뒤로가기 1회 — popstate 발화 자체를 기다린다(fees-mobile 과 같은 하네스). */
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

/** 변경 요청의 응답을 붙잡아 둔다 — 돌려받은 함수를 부르면 성공으로 끝난다. */
function holdChange() {
  let release = () => {};
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  respondToChange = () => held;
  return () => release();
}

describe.each(CONFIRM_CASES)('$title 확인 창', (confirmCase) => {
  const { title, cancel, confirm, request, done, sectionHeading } = confirmCase;

  it('Esc·취소 버튼·바깥 누름으로 닫히고, 요청 없이 누른 버튼으로 초점이 돌아온다', async () => {
    const { user, triggerButton, dialog } = await openConfirm(confirmCase);
    expect(dialog.contains(document.activeElement)).toBe(true);

    const closeWays = [
      () => user.keyboard('{Escape}'),
      () => user.click(within(screen.getByRole('dialog', { name: title })).getByRole('button', { name: cancel })),
      pressOutside,
    ];
    for (const [index, close] of closeWays.entries()) {
      if (index > 0) await user.click(triggerButton);
      await screen.findByRole('dialog', { name: title });
      await close();
      await waitFor(() => expect(screen.queryByRole('dialog', { name: title })).not.toBeInTheDocument());
      await waitFor(() => expect(triggerButton).toHaveFocus());
    }
    expect(sentRequests).toEqual([]);
  });

  it('확인하면 한 번만 보내고, 끝나면 창이 닫히며 초점이 구역 제목으로 간다', async () => {
    const { user, dialog } = await openConfirm(confirmCase);
    await user.click(within(dialog).getByRole('button', { name: confirm }));

    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(sectionHeading()).toHaveFocus());
    expect(sentRequests.map(({ target }) => target)).toEqual([request]);
    expect(mockAddToast.mock.calls).toEqual([[done]]);
  });
});

// 납부 기록 취소만 다르다 — 적던 사유가 있어 실패해도 닫지 않는다(아래 묶음).
describe.each(CONFIRM_CASES.filter((confirmCase) => confirmCase !== VOID_PAYMENT))('$title 확인 창의 실패', (confirmCase) => {
  const { title, cancel, confirm, sectionHeading } = confirmCase;

  it('실패하면 서버 문구를 알리고 닫히며 초점이 구역 제목으로 가고, 다시 열어 취소하면 누른 버튼으로 간다', async () => {
    respondToChange = () => HttpResponse.json({ ok: false, message: '처리하지 못했습니다.', data: null }, { status: 400 });
    const { user, triggerButton, dialog } = await openConfirm(confirmCase);
    await user.click(within(dialog).getByRole('button', { name: confirm }));

    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(sectionHeading()).toHaveFocus());
    expect(mockAddToast.mock.calls).toEqual([['처리하지 못했습니다.', { variant: 'error' }]]);

    await waitFor(() => expect(triggerButton).toBeEnabled());
    await user.click(triggerButton);
    await user.click(within(await screen.findByRole('dialog', { name: title })).getByRole('button', { name: cancel }));
    await waitFor(() => expect(triggerButton).toHaveFocus());
  });
});

describe('보내는 동안의 잠금', () => {
  it.each([
    { confirmCase: CANCEL_BILL, busyLabel: '청구 취소 중' },
    { confirmCase: VOID_PAYMENT, busyLabel: '납부 기록 취소 중' },
  ])('$confirmCase.title 창은 Esc·바깥 누름·뒤로 가기로 닫히지 않고, 다시 보낼 수 없다', async ({ confirmCase, busyLabel }) => {
    const release = holdChange();
    const { user, dialog } = await openConfirm(confirmCase);
    // 납부 기록 취소는 뒤에 납부 내역 창이 함께 열려 있다 — 둘 다 남아야 한다.
    const openDialogs = screen.getAllByRole('dialog', { hidden: true });
    expect(openDialogs).toHaveLength(confirmCase.through ? 2 : 1);

    const confirmButton = within(dialog).getByRole('button', { name: confirmCase.confirm });
    await user.click(confirmButton);
    await waitFor(() => expect(confirmButton).toBeDisabled());
    expect(within(dialog).getByRole('button', { name: confirmCase.cancel })).toBeDisabled();
    expect(within(dialog).getByRole('status')).toHaveTextContent(busyLabel);

    await user.keyboard('{Escape}');
    await pressOutside();
    await pressBack();
    await user.click(confirmButton);
    for (const openDialog of openDialogs) {
      expect(openDialog).toBeInTheDocument();
      expect(openDialog).toHaveAttribute('aria-busy', 'true');
    }

    release();
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(confirmCase.sectionHeading()).toHaveFocus());
    expect(sentRequests.map(({ target }) => target)).toEqual([confirmCase.request]);
  });
});

describe('납부 기록 취소 창과 납부 내역 창', () => {
  const LEAVE_TITLE = '저장하지 않은 변경이 있어요';

  it.each([
    { width: '모바일', isDesktop: false },
    { width: '데스크탑', isDesktop: true },
  ])('$width 에서 열면 사유 칸이 아니라 창이 초점을 받고, 닫으면 누른 버튼으로 돌아온다', async ({ isDesktop }) => {
    vi.stubGlobal('matchMedia', (query: string) => ({
      matches: query.includes('min-width') && isDesktop,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    }));
    const { user, triggerButton, dialog } = await openConfirm(VOID_PAYMENT);
    expect(dialog).toHaveFocus();

    await user.tab();
    expect(within(dialog).getByLabelText('취소 사유 (선택)')).toHaveFocus();

    await user.click(within(dialog).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(triggerButton).toHaveFocus());
    expect(sentRequests).toEqual([]);
  });

  it.each([
    { way: 'Esc', close: () => userEvent.keyboard('{Escape}') },
    { way: '바깥 누름', close: pressOutside },
    { way: '뒤로 가기', close: pressBack },
  ])('$way 는 확인 창만 닫고 내역 창은 남긴다', async ({ close }) => {
    const { dialog } = await openConfirm(VOID_PAYMENT);
    await close();
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: '납부 내역 · 김민지' })).toBeInTheDocument();
  });

  it.each([
    { way: '닫기 버튼', close: () => userEvent.click(screen.getByRole('button', { name: '닫기' })) },
    { way: 'Esc', close: () => userEvent.keyboard('{Escape}') },
    { way: '바깥 누름', close: pressOutside },
    { way: '뒤로 가기', close: pressBack },
  ])('$way — 적은 사유가 있으면 닫기 전에 묻는다. 계속 쓰면 사유가 남고, 닫으면 누른 버튼으로 돌아온다', async ({ close }) => {
    const { user, triggerButton, dialog } = await openConfirm(VOID_PAYMENT);
    const reasonInput = within(dialog).getByLabelText('취소 사유 (선택)');
    await user.type(reasonInput, '중복 기록');

    await close();
    const leaveDialog = await screen.findByRole('dialog', { name: LEAVE_TITLE });
    expect(screen.getAllByRole('dialog', { hidden: true })).toHaveLength(3);
    await user.click(within(leaveDialog).getByRole('button', { name: '계속 쓰기' }));
    await waitFor(() => expect(leaveDialog).not.toBeInTheDocument());
    expect(dialog).toBeInTheDocument();
    expect(reasonInput).toHaveValue('중복 기록');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));

    await close();
    await user.click(within(await screen.findByRole('dialog', { name: LEAVE_TITLE })).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: '납부 내역 · 김민지' })).toBeInTheDocument();
    await waitFor(() => expect(triggerButton).toHaveFocus());
    expect(sentRequests).toEqual([]);
  });

  it('사유를 적은 채 뒤로 가면 묻는 창·취소 창·내역 창 차례로 하나씩 닫힌다', async () => {
    const { user, dialog } = await openConfirm(VOID_PAYMENT);
    const reasonInput = within(dialog).getByLabelText('취소 사유 (선택)');
    await user.type(reasonInput, '중복 기록');

    await pressBack();
    expect(screen.getByRole('dialog', { name: LEAVE_TITLE })).toBeInTheDocument();
    await pressBack();
    expect(screen.queryByRole('dialog', { name: LEAVE_TITLE })).not.toBeInTheDocument();
    expect(reasonInput).toHaveValue('중복 기록');

    await user.clear(reasonInput);
    await pressBack();
    expect(dialog).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '납부 내역 · 김민지' })).toBeInTheDocument();
    await pressBack();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('공백만 적었으면 묻지 않고 닫는다', async () => {
    const { user, dialog } = await openConfirm(VOID_PAYMENT);
    await user.type(within(dialog).getByLabelText('취소 사유 (선택)'), '   ');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    expect(screen.queryByRole('dialog', { name: LEAVE_TITLE })).not.toBeInTheDocument();
  });

  it('사유를 적어 보내는 동안에는 묻지도 닫지도 않고, 끝나면 묻지 않고 닫혀 초점이 내역 창 제목으로 간다', async () => {
    const release = holdChange();
    const { user, dialog } = await openConfirm(VOID_PAYMENT);
    await user.type(within(dialog).getByLabelText('취소 사유 (선택)'), '중복 기록');
    const openDialogs = screen.getAllByRole('dialog', { hidden: true });
    const confirmButton = within(dialog).getByRole('button', { name: '기록 취소' });
    await user.click(confirmButton);
    await waitFor(() => expect(confirmButton).toBeDisabled());

    await user.keyboard('{Escape}');
    await pressOutside();
    await pressBack();
    expect(screen.getAllByRole('dialog', { hidden: true })).toEqual(openDialogs);

    release();
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(VOID_PAYMENT.sectionHeading()).toHaveFocus());
    expect(screen.queryByRole('dialog', { name: LEAVE_TITLE })).not.toBeInTheDocument();
  });

  it.each([
    { typed: '  중복 기록 ', body: { reason: '중복 기록' } },
    { typed: '   ', body: {} },
  ])('적은 사유($typed)는 앞뒤 공백을 빼고 요청에 실린다', async ({ typed, body }) => {
    const { user, dialog } = await openConfirm(VOID_PAYMENT);
    await user.type(within(dialog).getByLabelText('취소 사유 (선택)'), typed);
    await user.click(within(dialog).getByRole('button', { name: '기록 취소' }));

    await waitFor(() => expect(sentRequests).toHaveLength(1));
    expect(JSON.parse(sentRequests[0]!.body)).toEqual(body);
  });

  it('실패하면 까닭을 창 안에 알리고 적던 사유를 남기며, 다시 보내 성공하면 닫힌다', async () => {
    respondToChange = () => HttpResponse.json({ ok: false, message: '처리하지 못했습니다.', data: null }, { status: 400 });
    const { user, dialog } = await openConfirm(VOID_PAYMENT);
    const reasonInput = within(dialog).getByLabelText('취소 사유 (선택)');
    const confirmButton = within(dialog).getByRole('button', { name: '기록 취소' });
    await user.type(reasonInput, '중복 기록');
    await user.click(confirmButton);

    expect(await within(dialog).findByRole('alert')).toHaveTextContent('처리하지 못했습니다.');
    expect(dialog).toBeInTheDocument();
    expect(reasonInput).toHaveValue('중복 기록');
    expect(confirmButton).toBeEnabled();
    expect(mockAddToast).not.toHaveBeenCalled();

    const release = holdChange();
    await user.click(confirmButton);
    await waitFor(() => expect(confirmButton).toBeDisabled());
    expect(within(dialog).queryByRole('alert')).not.toBeInTheDocument();
    release();
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(VOID_PAYMENT.sectionHeading()).toHaveFocus());
    expect(sentRequests.map(({ body }) => JSON.parse(body))).toEqual([{ reason: '중복 기록' }, { reason: '중복 기록' }]);
    expect(mockAddToast.mock.calls).toEqual([['납부 기록을 취소했습니다.']]);
  });

  it('곧바로 또 실패해도 까닭을 새로 알린다', async () => {
    respondToChange = () => HttpResponse.json({ ok: false, message: '처리하지 못했습니다.', data: null }, { status: 400 });
    const { user, dialog } = await openConfirm(VOID_PAYMENT);
    const confirmButton = within(dialog).getByRole('button', { name: '기록 취소' });
    await user.click(confirmButton);
    const firstAlert = await within(dialog).findByRole('alert');

    await user.click(confirmButton);
    await waitFor(() => expect(sentRequests).toHaveLength(2));
    await waitFor(() => expect(firstAlert).not.toBeInTheDocument());
    expect(await within(dialog).findByRole('alert')).toHaveTextContent('처리하지 못했습니다.');
  });

  it.each([
    { way: '닫기 버튼', close: (dialog: HTMLElement) => userEvent.click(within(dialog).getByRole('button', { name: '닫기' })) },
    { way: 'Esc', close: () => userEvent.keyboard('{Escape}') },
    { way: '바깥 누름', close: pressOutside },
    { way: '뒤로 가기', close: pressBack },
  ])('실패한 뒤 $way 로 닫으면 적던 사유를 묻고, 닫으면 초점이 누른 버튼으로 돌아오며 다시 열면 비어 있다', async ({ close }) => {
    respondToChange = () => HttpResponse.json({ ok: false, message: '처리하지 못했습니다.', data: null }, { status: 400 });
    const { user, triggerButton, dialog } = await openConfirm(VOID_PAYMENT);
    await user.type(within(dialog).getByLabelText('취소 사유 (선택)'), '중복 기록');
    await user.click(within(dialog).getByRole('button', { name: '기록 취소' }));
    await within(dialog).findByRole('alert');

    await close(dialog);
    await user.click(within(await screen.findByRole('dialog', { name: LEAVE_TITLE })).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());
    await waitFor(() => expect(triggerButton).toHaveFocus());

    await user.click(triggerButton);
    const reopened = await screen.findByRole('dialog', { name: VOID_PAYMENT.title });
    expect(within(reopened).getByLabelText('취소 사유 (선택)')).toHaveValue('');
    expect(within(reopened).queryByRole('alert')).not.toBeInTheDocument();
  });

  it('끝난 뒤에는 내역 창의 잠금이 풀려 닫을 수 있다', async () => {
    const { user, dialog } = await openConfirm(VOID_PAYMENT);
    await user.click(within(dialog).getByRole('button', { name: '기록 취소' }));
    await waitFor(() => expect(dialog).not.toBeInTheDocument());

    await user.keyboard('{Escape}');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });
});

describe('창마다 다른 것', () => {
  it('마지막 정책을 지워 목록이 빈 안내로 바뀌어도 초점은 화면 제목으로 간다', async () => {
    policies = [POLICY];
    const { user, dialog } = await openConfirm(DELETE_POLICY);
    await user.click(within(dialog).getByRole('button', { name: '삭제' }));

    expect(await screen.findByText('아직 등록된 회비 정책이 없습니다.')).toBeInTheDocument();
    await waitFor(() => expect(pageHeading()).toHaveFocus());
    expect(mockAddToast.mock.calls).toEqual([['회비 정책을 삭제했습니다.']]);
  });

  it.each([
    { enabled: true, description: /현재 자동매칭이 활성화된 계좌입니다\..*정말 삭제하시겠습니까\?/ },
    { enabled: false, description: /등록된 회비 계좌를 삭제할까요\?/ },
  ])('계좌 삭제의 안내(자동매칭 $enabled)는 창의 설명으로 읽힌다', async ({ enabled, description }) => {
    isMatchingEnabled = enabled;
    const { dialog } = await openConfirm(DELETE_ACCOUNT);
    await waitFor(() => expect(dialog).toHaveAccessibleDescription(description));
  });
});
