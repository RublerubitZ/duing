import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { CashbookEntry, FeeBill, FeePolicy } from '@duing/types';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { CashbookEntryDialog } from '@/app/manage/clubs/[clubId]/fees/_components/CashbookEntryDialog';
import { CreatePolicyDialog } from '@/app/manage/clubs/[clubId]/fees/_components/CreatePolicyDialog';
import { GenerateBillsDialog } from '@/app/manage/clubs/[clubId]/fees/_components/GenerateBillsDialog';
import { RecordPaymentDialog } from '@/app/manage/clubs/[clubId]/fees/_components/RecordPaymentDialog';

import { closersFor, describeUnsavedClose, discardConfirm, settleHistory } from '../shared/describeUnsavedClose';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

/** 회비 창 네 개 — 적은 내용이 있으면 닫기 전에 묻는다(#1952). */
const CLUB_ID = 7;
const CASHBOOK_URL = `*/leader/clubs/${CLUB_ID}/cashbook`;
const POLICIES_URL = `*/leader/clubs/${CLUB_ID}/fee-policies`;
const PAYMENTS_URL = `*/leader/clubs/${CLUB_ID}/fee-bills/100/payments`;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (body: unknown) => HttpResponse.json({ ok: true, message: null, data: body });

const POLICY: FeePolicy = {
  id: 5,
  name: '월 회비',
  amount: 10000,
  billingType: 'MONTHLY',
  targetType: 'ALL_MEMBERS',
  active: true,
  autoIssue: false,
  issueDay: null,
  dueDay: null,
};

const BILL: FeeBill = {
  id: 100,
  clubId: CLUB_ID,
  userId: 42,
  feePolicyId: 5,
  amount: 10000,
  billingPeriod: '2026-07',
  billingStartDate: '2026-07-01',
  billingEndDate: '2026-07-31',
  dueDate: '2026-07-31',
  status: 'PARTIAL_PAID',
  displayStatus: 'PARTIAL_PAID',
  paidAmount: 4000,
  remainingAmount: 6000,
};

const BANK_ENTRY: CashbookEntry = {
  id: 7,
  entryType: 'EXPENSE',
  source: 'BANK_API',
  categoryCode: 'MT',
  customCategory: null,
  amount: 30000,
  description: '자동 출금',
  transactionDate: '2026-09-03',
  memo: null,
  attachmentUrl: null,
  bankTransactionId: 9,
  excluded: false,
  createdAt: '2026-09-03T00:00:00',
};

const server = setupServer(http.get(POLICIES_URL, () => json([POLICY])));
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
const withProviders = (dialog: React.ReactElement) => (
  <QueryClientProvider client={queryClient}>
    <ApiClientProvider client={apiClient}>
      <ToastProvider>{dialog}</ToastProvider>
    </ApiClientProvider>
  </QueryClientProvider>
);

type User = ReturnType<typeof userEvent.setup>;
const change = (label: string | RegExp, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
const windowClosed = () => waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
const savingStarted = () => waitFor(() => expect(screen.getByRole('button', { name: '취소' })).toBeDisabled());

/** 창이 요청을 스스로 보낸다 — 성공 응답과 끝나지 않는 응답으로 저장 성공·저장 중을 만든다. */
function savingThrough(url: string, press: (user: User) => Promise<void>) {
  return {
    submit: async (user: User) => {
      server.use(http.post(url, () => json(1)));
      await press(user);
      await windowClosed();
    },
    startSaving: async (user: User) => {
      server.use(http.post(url, () => delay('infinite')));
      await press(user);
      await savingStarted();
    },
  };
}

/** Esc 로 닫아 보고 물었는지 돌려준다. */
async function asksOnEscape(user: User) {
  await user.keyboard('{Escape}');
  return discardConfirm() !== null;
}

describe('장부 등록 창', () => {
  describeUnsavedClose({
    renderWindow: ({ onClose }) =>
      withProviders(<CashbookEntryDialog clubId={CLUB_ID} entryType="EXPENSE" onClose={onClose} />),
    inputName: '설명',
    closeButtonName: '취소',
    ...savingThrough(CASHBOOK_URL, async (user) => {
      change('금액(원)', '30000');
      await user.click(screen.getByRole('button', { name: '등록' }));
    }),
  });

  it.each([
    ['카테고리', 'DINING', 'MT'],
    ['금액(원)', '5000', '30000'],
    ['설명', 'MT 버스비', '자동 출금'],
    ['거래일', '2026-09-04', '2026-09-03'],
    ['메모(선택)', '영수증 확인', ''],
  ])('수정 창의 %s 칸은 바꾸면 묻고, 열 때 값으로 되돌리면 묻지 않는다', async (label, changed, original) => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const entry: CashbookEntry = { ...BANK_ENTRY, source: 'MANUAL', bankTransactionId: null };
    render(withProviders(<CashbookEntryDialog clubId={CLUB_ID} entryType="EXPENSE" entry={entry} onClose={onClose} />));

    change(label, changed);
    expect(await asksOnEscape(user)).toBe(true);
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    expect(screen.getByLabelText(label)).toHaveValue(label === '금액(원)' ? Number(changed) : changed);

    change(label, original);
    expect(await asksOnEscape(user)).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('은행에서 온 항목은 잠긴 칸을 적은 것으로 보지 않는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      withProviders(<CashbookEntryDialog clubId={CLUB_ID} entryType="EXPENSE" entry={BANK_ENTRY} onClose={onClose} />),
    );
    change('메모(선택)', '확인');
    change('메모(선택)', '');
    expect(await asksOnEscape(user)).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('저장에 실패하면 적은 내용이 남고 닫을 때 다시 묻는다', async () => {
    server.use(
      http.post(CASHBOOK_URL, () =>
        HttpResponse.json({ ok: false, message: '등록에 실패했습니다.', data: null }, { status: 400 }),
      ),
    );
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(withProviders(<CashbookEntryDialog clubId={CLUB_ID} entryType="EXPENSE" onClose={onClose} />));
    change('금액(원)', '30000');
    change('설명', 'MT 버스비');
    await user.click(screen.getByRole('button', { name: '등록' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('등록에 실패했습니다.');

    expect(screen.getByLabelText('설명')).toHaveValue('MT 버스비');
    expect(await asksOnEscape(user)).toBe(true);
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('회비 정책 창', () => {
  describeUnsavedClose({
    renderWindow: ({ onClose }) => withProviders(<CreatePolicyDialog clubId={CLUB_ID} onClose={onClose} />),
    inputName: /정책 이름/,
    closeButtonName: '취소',
    ...savingThrough(POLICIES_URL, async (user) => {
      change(/금액/, '10000');
      await user.click(screen.getByRole('button', { name: '추가' }));
    }),
  });

  it('유형·대상·자동 발행은 바꾸면 묻고, 되돌리면 묻지 않는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(withProviders(<CreatePolicyDialog clubId={CLUB_ID} onClose={onClose} />));
    const keepWriting = () => user.click(screen.getByRole('button', { name: '계속 쓰기' }));

    change('회비 유형', 'YEARLY');
    expect(await asksOnEscape(user)).toBe(true);
    await keepWriting();
    change('회비 유형', 'MONTHLY');

    await user.click(screen.getByRole('radio', { name: '특정 부원' }));
    expect(await asksOnEscape(user)).toBe(true);
    await keepWriting();
    await user.click(screen.getByRole('radio', { name: '전체 부원' }));

    await user.click(screen.getByRole('checkbox', { name: '매월 자동 발행' }));
    expect(await asksOnEscape(user)).toBe(true);
    await keepWriting();
    await user.click(screen.getByRole('checkbox', { name: '매월 자동 발행' }));

    expect(await asksOnEscape(user)).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('수정 창은 채워 둔 금액·발행일을 고쳤다가 되돌리면 묻지 않는다', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    const autoPolicy: FeePolicy = { ...POLICY, autoIssue: true, issueDay: 5, dueDay: 20 };
    render(withProviders(<CreatePolicyDialog clubId={CLUB_ID} policy={autoPolicy} onClose={onClose} />));

    change(/금액/, '12000');
    change(/발행일/, '6');
    expect(await asksOnEscape(user)).toBe(true);
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    change(/금액/, '10000');
    change(/발행일/, '5');
    expect(await asksOnEscape(user)).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('납부 기록 창', () => {
  describeUnsavedClose({
    renderWindow: ({ onClose }) =>
      withProviders(<RecordPaymentDialog clubId={CLUB_ID} bill={BILL} memberName="김민지" onClose={onClose} />),
    inputName: /메모/,
    closeButtonName: '취소',
    ...savingThrough(PAYMENTS_URL, (user) => user.click(screen.getByRole('button', { name: '기록' }))),
  });

  it.each([
    [/납부 금액/, '5000', '6000'],
    [/납부 수단/, 'TRANSFER', 'CASH'],
    [/납부일/, '2026-07-02', null],
  ])('미리 채운 %s 칸은 바꾸면 묻고, 되돌리면 묻지 않는다', async (label, changed, original) => {
    const user = userEvent.setup();
    const onClose = vi.fn();
    render(
      withProviders(<RecordPaymentDialog clubId={CLUB_ID} bill={BILL} memberName="김민지" onClose={onClose} />),
    );
    const openedDate = screen.getByLabelText<HTMLInputElement>(/납부일/).value;
    change(label, changed);
    expect(await asksOnEscape(user)).toBe(true);
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));

    change(label, original ?? openedDate);
    expect(await asksOnEscape(user)).toBe(false);
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});

describe('회비 청구 발행 창', () => {
  const BILLS_URL = `${POLICIES_URL}/${POLICY.id}/bills`;
  const open = async () => {
    const onClose = vi.fn();
    render(withProviders(<GenerateBillsDialog clubId={CLUB_ID} onClose={onClose} />));
    await screen.findByLabelText('회비 정책 선택');
    await settleHistory();
    return onClose;
  };
  const write = () => {
    change('회비 정책 선택', String(POLICY.id));
    change(/청구 회차/, '2026-07');
  };

  beforeEach(() => {
    window.history.replaceState({ marker: 'prev' }, '', '/test-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
  });
  afterEach(settleHistory);

  // 정책을 고르기 전에는 취소 버튼이 없다.
  it.each(closersFor('취소').slice(1))('%s — 정책을 고르지 않았으면 바로 닫힌다', async (_name, close) => {
    const onClose = await open();
    await close(userEvent.setup());
    expect(discardConfirm()).not.toBeInTheDocument();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it.each(closersFor('취소'))('%s — 적었으면 묻고, 계속 쓰기는 남기고 닫기는 닫는다', async (_name, close) => {
    const user = userEvent.setup();
    const onClose = await open();
    write();

    await close(user);
    expect(discardConfirm()).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await settleHistory();
    expect(screen.getByLabelText(/청구 회차/)).toHaveValue('2026-07');

    await close(user);
    await user.click(screen.getByRole('button', { name: '닫기' }));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('정책만 골라도 고른 것이 있어 묻는다', async () => {
    await open();
    change('회비 정책 선택', String(POLICY.id));
    expect(await asksOnEscape(userEvent.setup())).toBe(true);
  });

  it('발행하는 동안에는 닫히지도 묻지도 않고, 발행에 성공하면 묻지 않고 닫힌다', async () => {
    const user = userEvent.setup();
    const onClose = await open();
    write();
    let finish = () => {};
    server.use(
      http.post(BILLS_URL, async () => {
        await new Promise<void>((resolve) => {
          finish = resolve;
        });
        return json({ created: 1, skipped: 0, skippedUserIds: [] });
      }),
    );
    await user.click(screen.getByRole('button', { name: '발행' }));
    await savingStarted();
    for (const [, close] of closersFor('취소')) await close(user);
    expect(discardConfirm()).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    await waitFor(() => {
      finish();
      expect(onClose).toHaveBeenCalledTimes(1);
    });
    expect(discardConfirm()).not.toBeInTheDocument();
  });
});
