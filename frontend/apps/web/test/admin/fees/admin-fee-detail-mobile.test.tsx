import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';
import type { ReactNode } from 'react';

import type {
  AdminFeeAuditLog,
  AdminFeeBillRow,
  AdminFeeClubDetail,
  AdminFeePaymentRow,
  AdminFeePolicy,
} from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { AdminFeeClubDetailPage } from '@/app/admin/fees/[clubId]/_pages/AdminFeeClubDetailPage';

// 기간·탭은 주소가 진실이다 — replace 가 쓴 주소를 화면이 되읽게 잇는다.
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
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** 회비 감사 상세의 모바일(768px 미만) 모양 — 숫자 한 카드·한 줄 탭·줄 목록. 표와 탭 동작은 admin-fee-detail.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const pageOf = (content: unknown[]) =>
  json({ content, page: 0, size: 20, totalElements: content.length, totalPages: 1, hasNext: false });

// 청구 건수는 네 상태의 합(취소 포함)이고, 금액은 취소를 뺀 값이다 — 서버 계산 그대로다.
const makeDetail = (overrides: Partial<AdminFeeClubDetail> = {}): AdminFeeClubDetail => ({
  clubId: 10, clubName: '들꽃', clubStatus: 'ACTIVE', memberCount: 25, activePolicyCount: 1, billCount: 10,
  paidCount: 4, unpaidCount: 3, overdueCount: 2, cancelledCount: 1, totalBilled: 135_000, totalPaid: 60_000,
  outstanding: 75_000, collectionRate: 44.4, bankMatchingActive: false, ...overrides,
});
const makeBill = (overrides: Partial<AdminFeeBillRow> = {}): AdminFeeBillRow => ({
  billId: 1, userId: 31, userName: '한도윤', studentId: '20231234', generation: 12, policyName: '정기 회비',
  billingPeriod: '2026-09', amount: 15_000, paidAmount: 5_000, status: 'PARTIAL_PAID', overdue: false,
  createdAt: '2026-09-01T01:00:00Z', dueDate: '2026-12-31', lastPaidAt: '2026-09-02T03:00:00Z', ...overrides,
});
const makePayment = (overrides: Partial<AdminFeePaymentRow> = {}): AdminFeePaymentRow => ({
  paymentId: 1, billId: 1, userName: '한도윤', amount: 15_000, method: 'TRANSFER', paidAt: '2026-09-02T03:00:00Z',
  matchType: 'MANUAL', counterparty: '한도윤12기', recordedByName: '정하늘', status: 'ACTIVE',
  voidedByName: null, voidedAt: null, voidReason: null, ...overrides,
});
const makePolicy = (overrides: Partial<AdminFeePolicy> = {}): AdminFeePolicy => ({
  policyId: 1, name: '정기 회비', amount: 15_000, billingType: 'MONTHLY', targetType: 'ALL_MEMBERS', active: true,
  autoIssue: true, issueDay: 1, dueDay: 10, billCount: 9, paidCount: 4, paymentRate: 44.4,
  createdAt: '2026-08-01T00:00:00Z', ...overrides,
});

const AUDIT_LOG: AdminFeeAuditLog = {
  eventId: 1, eventType: 'FEE_POLICY_UPDATED', actorUserId: 31, actorName: '정하늘', createdAt: '2026-09-02T03:00:00Z',
  reason: null, refs: { feePolicyId: 1, feeBillId: null, paymentId: null, bankTransactionId: null }, detail: null,
};

let detail = makeDetail();
let bills: AdminFeeBillRow[] = [];
let payments: AdminFeePaymentRow[] = [];
let policies: AdminFeePolicy[] = [];
let detailRequests: string[] = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();

const server = setupServer(
  http.get('*/admin/fees/10', ({ request }) => {
    detailRequests.push(new URL(request.url).search);
    return json(detail);
  }),
  http.get('*/admin/fees/10/bills', () => pageOf(bills)),
  http.get('*/admin/fees/10/payments', () => pageOf(payments)),
  http.get('*/admin/fees/10/policies', () => json(policies)),
  http.get('*/admin/fees/10/audit-comments', () => json([])),
  http.get('*/admin/fees/10/audit-logs', () => pageOf([AUDIT_LOG])),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
  detail = makeDetail();
  bills = [makeBill()];
  payments = [makePayment()];
  policies = [makePolicy()];
  detailRequests = [];
  navigation.search = '';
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
  vi.restoreAllMocks();
});
afterAll(() => server.close());

const renderPage = (search = '') => {
  navigation.search = search;
  return render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <AdminFeeClubDetailPage clubId={10} />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
};
const resizeTo = (desktop: boolean) => {
  isDesktop = desktop;
  act(() => widthListeners.forEach((notify) => notify()));
};
const findCard = () => screen.findByRole('region', { name: '동아리 회비 현황' });
/** 줄 목록이 표의 열을 모두 담는지 본다 — 표에 열이 늘면 뒤의 대조가 깨진다. */
const expectRowCoversTable = async (rowText: RegExp, textByColumn: Record<string, string>) => {
  const row = (await screen.findByText(rowText)).closest('li');
  Object.values(textByColumn).forEach((text) => expect(row).toHaveTextContent(text));
  expect(screen.queryByRole('table')).not.toBeInTheDocument();
  resizeTo(true);
  expect(screen.getAllByRole('columnheader').map((header) => header.textContent)).toEqual(Object.keys(textByColumn));
};

describe('회비 감사 상세 — 모바일', () => {
  it('숫자 열 개가 카드 하나에 모두 있고, 미납·연체는 경고색이다', async () => {
    renderPage();
    const card = await findCard();
    [
      '75,000원 미수금', '수납 60,000원', '수납률 44.4%', '청구 10건', '완납4건', '미납3건', '연체2건', '취소1건',
      '회원 25명', '활성 정책 1개',
    ].forEach((text) => expect(card).toHaveTextContent(text));
    expect(within(card).getByText('3건')).toHaveClass('text-coral-deep');
    expect(within(card).getByText('2건')).toHaveClass('text-coral-deep');
    expect(within(card).getByText('4건')).not.toHaveClass('text-coral-deep');
  });

  it('미수금·미납·연체가 0 이면 경고색을 쓰지 않는다', async () => {
    detail = makeDetail({
      billCount: 9, paidCount: 9, unpaidCount: 0, overdueCount: 0, cancelledCount: 0, totalPaid: 135_000,
      outstanding: 0, collectionRate: 100,
    });
    renderPage();
    const card = await findCard();
    expect(card).toHaveTextContent('0원 미수금');
    expect(card.querySelector('.text-coral-deep')).toBeNull();
  });

  it('카드에 전체 기간 미수금이 있고 상세 조회는 한 번이다', async () => {
    detail = makeDetail({ totalOutstandingAllTime: 105_000 });
    renderPage();

    expect(await findCard()).toHaveTextContent('전체 기간 미수금 105,000원');
    expect(detailRequests).toEqual(['?from=2026-09-01']);
  });

  it('전체를 고르거나 서버가 값을 주지 않으면 카드에 전체 기간 미수금이 없다', async () => {
    const { unmount } = renderPage();
    expect(await findCard()).not.toHaveTextContent('전체 기간');
    unmount();

    detail = makeDetail({ totalOutstandingAllTime: 105_000 });
    renderPage('period=ALL');
    expect(await findCard()).not.toHaveTextContent('전체 기간');
  });

  it('이번 학기 청구가 0건이면 카드에 까닭을 적고, 지난 학기가 0건이면 적지 않는다', async () => {
    detail = makeDetail({ billCount: 0, totalBilled: 0, totalPaid: 0, outstanding: 0, collectionRate: 0 });
    const { unmount } = renderPage();
    expect(await findCard()).toHaveTextContent('이번 학기에 시작한 청구가 아직 없어요.');
    unmount();

    renderPage('period=PREV_SEMESTER');
    const card = await findCard();
    expect(card).toHaveTextContent('청구 0건');
    expect(card).not.toHaveTextContent('아직 없어요');
  });

  it.each([
    ['bills', '한도윤'],
    ['payments', '한도윤'],
    ['audit-logs', '정하늘'],
  ])('%s 탭 — 기간을 바꾸면 새로 받는 동안 이전 기간의 줄을 보이지 않는다', async (tab, rowText) => {
    const user = userEvent.setup();
    renderPage(`tab=${tab}`);
    await screen.findByText(rowText);

    server.use(http.get(`*/admin/fees/10/${tab}`, () => delay('infinite')));
    await user.selectOptions(screen.getByRole('combobox', { name: '기간' }), 'PREV_SEMESTER');

    expect(await screen.findByText(/^2026\.03\.01 ~ 2026\.08\.31/)).toBeInTheDocument();
    expect(screen.queryByText(rowText)).not.toBeInTheDocument();
  });

  it.each([
    ['bills', '한도윤', '완납'],
    ['payments', '한도윤', '유효'],
    ['audit-logs', '정하늘', '정책'],
  ])('%s 탭 — 상태·유형 필터를 바꾸는 동안에는 이전 줄이 흐리게 남는다', async (tab, rowText, filterName) => {
    const user = userEvent.setup();
    renderPage(`tab=${tab}`);
    const busyBox = (await screen.findByText(rowText)).closest('[aria-busy]');

    server.use(http.get(`*/admin/fees/10/${tab}`, () => delay('infinite')));
    await user.click(within(screen.getByRole('group')).getByRole('button', { name: filterName }));

    await waitFor(() => expect(busyBox).toHaveAttribute('aria-busy', 'true'));
    expect(busyBox).toContainElement(screen.getByText(rowText));
  });

  it.each(['bills', 'payments'])('%s 줄 — 나간 부원은 이름 옆에 적고, 계정을 지운 사람은 "탈퇴 회원"만 적는다', async (tab) => {
    bills = [
      makeBill({ billId: 1, userName: '문태윤', formerMember: true, generation: null }),
      makeBill({ billId: 2, userName: null, formerMember: true, studentId: null, generation: null }),
    ];
    payments = [
      makePayment({ paymentId: 1, userName: '문태윤', formerMember: true }),
      makePayment({ paymentId: 2, userName: null, formerMember: true }),
    ];
    renderPage(`tab=${tab}`);

    expect((await screen.findByText('문태윤')).closest('li')).toHaveTextContent('문태윤 나간 부원');
    expect(screen.getByText('탈퇴 회원').closest('li')).not.toHaveTextContent('나간 부원');
  });

  it('탭을 옮기고 폭을 바꿔도 상세 조회(열람 이력)는 한 번이다', async () => {
    const user = userEvent.setup();
    renderPage();
    await findCard();

    for (const tab of ['정책', '청구', '납부', '의견·메모', '개요']) {
      await user.click(screen.getByRole('tab', { name: tab }));
      expect(screen.getByRole('tab', { name: tab })).toHaveAttribute('aria-selected', 'true');
    }
    resizeTo(true);
    resizeTo(false);
    await findCard();

    expect(detailRequests).toHaveLength(1);
  });

  it('고른 탭을 줄의 가운데로 당기되 화면은 밀지 않는다', async () => {
    const user = userEvent.setup();
    // jsdom 은 배치를 하지 않는다 — 줄은 왼쪽 16 에서 폭 300, 탭은 100 씩 이어진 것으로 둔다.
    const isStrip = (element: HTMLElement) => element.getAttribute('role') === 'tablist';
    vi.spyOn(HTMLElement.prototype, 'offsetLeft', 'get').mockImplementation(function (this: HTMLElement) {
      if (isStrip(this) || !this.parentElement) return 16;
      return 16 + [...this.parentElement.children].indexOf(this) * 100;
    });
    vi.spyOn(HTMLElement.prototype, 'offsetWidth', 'get').mockReturnValue(100);
    vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(300);
    const scrollIntoView = vi.fn();
    vi.stubGlobal('scrollTo', vi.fn());
    Element.prototype.scrollIntoView = scrollIntoView;
    renderPage();
    const tabs = screen.getAllByRole('tab');

    await user.click(tabs[5]!);

    // 여섯째 탭의 왼쪽 500 − (300 − 100) / 2
    expect(screen.getByRole('tablist').scrollLeft).toBe(400);
    expect(scrollIntoView).not.toHaveBeenCalled();
    expect(window.scrollTo).not.toHaveBeenCalled();
  });

  it('상세를 받지 못해도 기간을 바꿀 수 있다', async () => {
    server.use(
      http.get('*/admin/fees/10', ({ request }) => {
        detailRequests.push(new URL(request.url).search);
        return HttpResponse.json({ ok: false, message: '잠시 후 다시 시도해 주세요.', data: null }, { status: 400 });
      }),
    );
    const user = userEvent.setup();
    renderPage();
    expect(await screen.findByText('동아리 회비 현황을 불러오지 못했어요.')).toBeInTheDocument();

    await user.selectOptions(screen.getByRole('combobox', { name: '기간' }), 'LAST_30D');

    await waitFor(() => expect(detailRequests).toEqual(['?from=2026-09-01', '?from=2026-11-29&to=2026-12-29']));
  });

  it('청구 줄에 표의 열이 모두 있다', async () => {
    renderPage('tab=bills');
    await expectRowCoversTable(/^한도윤$/, {
      회원: '한도윤', 학번: '20231234', 기수: '12기', 회차: '2026-09', 정책: '정기 회비', 금액: '금액 15,000원',
      납부액: '납부액 5,000원', 상태: '부분납', 생성일: '생성 2026.09.01 10:00', 마감일: '마감 2026-12-31',
      납부일: '납부 2026.09.02 12:00',
    });
  });

  it('탈퇴 회원·삭제된 정책·납부 없는 청구도 빈칸 없이 적는다', async () => {
    bills = [
      makeBill({
        userName: null, studentId: null, generation: null, policyName: null, paidAmount: 0, status: 'PENDING',
        overdue: true, dueDate: '2026-09-30', lastPaidAt: null,
      }),
    ];
    renderPage('tab=bills');

    const row = (await screen.findByText('탈퇴 회원')).closest('li');
    expect(row).toHaveTextContent('2026-09 · 삭제된 정책');
    expect(row).toHaveTextContent('마감 2026-09-30 · 납부 없음');
    expect(row).toHaveTextContent('연체');
    expect(row).not.toHaveTextContent(/null|기 /);
  });

  it('납부 줄에 표의 열이 모두 있다', async () => {
    renderPage('tab=payments');
    await expectRowCoversTable(/^한도윤$/, {
      입금자: '입금자 한도윤12기', 회원: '한도윤', 금액: '15,000원', 입금일: '입금 2026.09.02 12:00', 매칭: '매칭 수동',
      기록자: '기록자 정하늘', 상태: '유효',
    });
  });

  it('정정된 납부는 금액에 취소선을 긋고 사유·정정한 사람·시각을 적는다', async () => {
    payments = [
      makePayment({
        matchType: 'DIRECT', counterparty: null, status: 'VOIDED', voidedByName: '정하늘',
        voidedAt: '2026-09-03T03:00:00Z', voidReason: '금액 오기입',
      }),
    ];
    renderPage('tab=payments');

    const amount = await screen.findByText(/15,000원/);
    expect(amount).toHaveClass('line-through');
    const note = screen.getByText('금액 오기입 · 정하늘 · 2026.09.03 12:00');
    expect(note).not.toHaveClass('line-through');
    expect(amount.closest('li')).toHaveTextContent('입금자 —');
    expect(amount.closest('li')).toHaveTextContent('정정됨');
  });

  it('의견 삭제를 두 번 두드리면 되묻기만 하고, 잠시 뒤 눌러야 지운다', async () => {
    let deleteCount = 0;
    server.use(
      http.get('*/admin/fees/10/audit-comments', () =>
        json([{
          commentId: 7, kind: 'OPERATION_MEMO', status: null, content: '영수증 확인함', authorName: '김총무',
          createdAt: '2026-12-28T03:00:00Z', updatedAt: '2026-12-28T03:00:00Z',
        }]),
      ),
      http.delete('*/admin/fees/10/audit-comments/7', () => {
        deleteCount += 1;
        return json(null);
      }),
    );
    renderPage('tab=comments');
    const memo = within((await screen.findByText('영수증 확인함')).closest('li')!);
    fireEvent.click(memo.getByRole('button', { name: '삭제' }));
    fireEvent.click(memo.getByRole('button', { name: '정말 삭제' }));
    // 요청은 누른 뒤 조금 있다 나간다.
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(deleteCount).toBe(0);

    vi.setSystemTime(Date.now() + 301);
    fireEvent.click(memo.getByRole('button', { name: '정말 삭제' }));
    await waitFor(() => expect(deleteCount).toBe(1));
  });

  it('정책 줄에 표의 열이 모두 있다', async () => {
    renderPage('tab=policies');
    await expectRowCoversTable(/^정기 회비$/, {
      정책명: '정기 회비', 대상: '대상 전체', 금액: '15,000원', 유형: '월 회비', 상태: '활성', '청구 건수': '청구 9건',
      납부율: '납부율 44.4%',
    });
  });
});
