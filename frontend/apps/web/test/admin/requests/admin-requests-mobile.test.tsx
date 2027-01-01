import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { AdminPromotionRequestDetail, AdminReportDetail, AdminSuccessionDetail } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { AdminSuccessionDetailPage } from '@/app/admin/leader-succession/_pages/AdminSuccessionDetailPage';
import { AdminSuccessionListPage } from '@/app/admin/leader-succession/_pages/AdminSuccessionListPage';
import { AdminPromotionRequestDetailPage } from '@/app/admin/promotion-requests/_pages/AdminPromotionRequestDetailPage';
import { AdminPromotionRequestsListPage } from '@/app/admin/promotion-requests/_pages/AdminPromotionRequestsListPage';
import { AdminReportDetailPage } from '@/app/admin/reports/_pages/AdminReportDetailPage';
import { AdminReportsListPage } from '@/app/admin/reports/_pages/AdminReportsListPage';

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** 신고·홍보 요청·회장 승계의 모바일(768px 미만) 모양 — 카드 목록·상세 카드·고정 바·처리 시트. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

const makeReport = (): AdminReportDetail => ({
  id: 2, targetType: 'CLUB', targetId: 12, targetLabel: '코드브루', reasonCode: 'FRAUD', status: 'PENDING',
  createdAt: '2026-06-06T00:30:00Z', reporter: { id: 31, name: '오지훈' }, detail: '전수조사 부탁드립니다.',
  actionNote: null, handledBy: null, handledAt: null,
});
const makePromotion = (): AdminPromotionRequestDetail => ({
  id: 3, club: { id: 22, name: '두잉코드' }, requester: { id: 41, name: '박도현' }, title: '겨울 정기 공연',
  description: '정기 공연을 알리고 싶습니다.', suggestedBannerImageUrl: null, suggestedLinkUrl: 'javascript:alert(1)',
  status: 'PENDING', createdAt: '2026-12-26T05:00:00Z', actionNote: null, handledBy: null, handledAt: null,
});
const makeSuccession = (): AdminSuccessionDetail => ({
  id: 4, club: { id: 34, name: '들꽃' }, requester: { id: 51, name: '이부회' }, currentLeader: null,
  reason: '현 회장이 휴학했습니다.', status: 'PENDING', createdAt: '2026-12-26T01:00:00Z',
  actionNote: null, handledBy: null, handledAt: null,
});
const HANDLED = { handledBy: { id: 1, name: '총동연 관리자' }, handledAt: '2026-12-27T02:00:00Z' };

let report = makeReport();
let promotion = makePromotion();
let succession = makeSuccession();
let listRequests: string[] = [];
let decisions: Array<{ path: string; body: unknown }> = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();

const pageOf = (item: unknown) =>
  json({ content: [item], page: 0, size: 20, totalElements: 41, totalPages: 3, hasNext: true });
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const decide = async (request: Request) => {
  const body: unknown = await request.json();
  decisions.push({ path: new URL(request.url).pathname.replace('/api/v1', ''), body });
  return { actionNote: isRecord(body) && typeof body.actionNote === 'string' ? body.actionNote : null, ...HANDLED };
};

const server = setupServer(
  http.get('*/admin/reports', ({ request }) => {
    listRequests.push(new URL(request.url).search);
    return pageOf(report);
  }),
  http.get('*/admin/promotion-requests', ({ request }) => {
    listRequests.push(new URL(request.url).search);
    return pageOf(promotion);
  }),
  http.get('*/admin/leader-succession-requests', ({ request }) => {
    listRequests.push(new URL(request.url).search);
    return pageOf({ ...succession, clubId: succession.club.id, clubName: succession.club.name });
  }),
  http.get('*/admin/reports/2', () => json(report)),
  http.get('*/admin/promotion-requests/3', () => json(promotion)),
  http.get('*/admin/leader-succession-requests/4', () => json(succession)),
  http.patch('*/admin/reports/2', async ({ request }) => {
    report = { ...report, ...(await decide(request)), status: 'DISMISSED' };
    return json(null);
  }),
  http.patch('*/admin/promotion-requests/3', async ({ request }) => {
    promotion = { ...promotion, ...(await decide(request)), status: 'ACCEPTED' };
    return json(null);
  }),
  http.patch('*/admin/leader-succession-requests/4', async ({ request }) => {
    succession = { ...succession, ...(await decide(request)), status: 'REJECTED' };
    return json(null);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 처리 창은 열린 직후의 확정을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00+09:00') });
  report = makeReport();
  promotion = makePromotion();
  succession = makeSuccession();
  listRequests = [];
  decisions = [];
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

const renderPage = (page: ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>{page}</ApiClientProvider>
    </QueryClientProvider>,
  );
};
const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const resizeTo = (desktop: boolean) => {
  isDesktop = desktop;
  act(() => widthListeners.forEach((notify) => notify()));
};

describe('처리 요청 목록 — 모바일', () => {
  it.each([
    { name: '신고', page: <AdminReportsListPage />, href: '/admin/reports/2', texts: ['코드브루', '대기', '동아리 · 사기/허위', '2026.06.06 09:30 신고'] },
    { name: '홍보 요청', page: <AdminPromotionRequestsListPage />, href: '/admin/promotion-requests/3', texts: ['두잉코드', '대기', '겨울 정기 공연', '박도현 · 2026.12.26 14:00 신청'] },
    { name: '회장 승계', page: <AdminSuccessionListPage />, href: '/admin/leader-succession/4', texts: ['들꽃', '대기', '요청자 이부회', '2026.12.26 10:00 요청'] },
  ])('$name — 표 대신 카드 하나가 상세 링크이고, 표에 있던 값과 총 건수를 보여 준다', async ({ page, href, texts }) => {
    renderPage(page);

    const card = await screen.findByRole('link');
    expect(card).toHaveAttribute('href', href);
    texts.forEach((text) => expect(within(card).getByText(text)).toBeInTheDocument());
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByText('41건')).toBeInTheDocument();
  });

  it('데스크탑은 표 그대로이고 건수 줄이 없다', async () => {
    isDesktop = true;
    renderPage(<AdminReportsListPage />);

    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.queryByText('41건')).not.toBeInTheDocument();
  });

  it('고른 상태 알약은 눌린 상태로 읽히고, 상태와 대상이 함께 요청에 실린다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminReportsListPage />);
    await screen.findByRole('link');
    const pills = within(screen.getByRole('group', { name: '상태' }));
    expect(pills.getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'true');

    await user.click(pills.getByRole('button', { name: '기각' }));
    await user.selectOptions(screen.getByRole('combobox', { name: '신고 대상' }), 'RECRUITMENT');

    expect(pills.getByRole('button', { name: '기각' })).toHaveAttribute('aria-pressed', 'true');
    expect(pills.getByRole('button', { name: '전체' })).toHaveAttribute('aria-pressed', 'false');
    await waitFor(() => expect(listRequests.at(-1)).toContain('status=DISMISSED&targetType=RECRUITMENT'));
  });

  it.each([
    ['홍보 요청', <AdminPromotionRequestsListPage key="promotion" />],
    ['회장 승계', <AdminSuccessionListPage key="succession" />],
  ])('%s — 동아리 ID 로 거르는 칸이 남아 있고 이름이 읽힌다', async (_name, page) => {
    const user = userEvent.setup();
    renderPage(page);
    await screen.findByRole('link');

    await user.type(screen.getByRole('spinbutton', { name: '동아리 ID' }), '7');

    await waitFor(() => expect(listRequests.at(-1)).toContain('clubId=7'));
  });
});

describe('처리 요청 상세 — 모바일', () => {
  const openSheet = async (user: ReturnType<typeof userEvent.setup>, trigger: string) => {
    await user.click(await screen.findByRole('button', { name: trigger }));
    const sheet = within(await screen.findByRole('dialog'));
    passDoubleTapWindow();
    return sheet;
  };

  it('신고 — 상세의 값을 모두 보여 주고 처리 버튼은 아래 고정 바에 하나만 있다', async () => {
    renderPage(<AdminReportDetailPage reportId={2} />);

    expect(await screen.findByRole('heading', { level: 2, name: '코드브루 (ID: 12)' })).toBeInTheDocument();
    ['신고 #2 · 2026.06.06 09:30', '대기', '동아리 · 사기/허위', '사유 본문', '전수조사 부탁드립니다.', '오지훈 (ID: 31)'].forEach(
      (text) => expect(screen.getByText(text)).toBeInTheDocument(),
    );
    const bar = screen.getByRole('region', { name: '신고 처리' });
    // 토스트가 바 위로 비켜 가는 표식.
    expect(bar).toHaveAttribute('data-bottom-bar');
    expect(screen.getAllByRole('button')).toEqual([within(bar).getByRole('button', { name: '신고 처리' })]);
  });

  it.each([
    { name: '신고', page: <AdminReportDetailPage reportId={2} />, badge: '해결' },
    { name: '홍보 요청', page: <AdminPromotionRequestDetailPage requestId={3} />, badge: '수락' },
    { name: '회장 승계', page: <AdminSuccessionDetailPage requestId={4} />, badge: '승인' },
  ])('처리된 $name — 처리자·일시·메모를 보여 주고 고정 바가 없다', async ({ page, badge }) => {
    report = { ...report, status: 'RESOLVED', actionNote: '확인했습니다.', ...HANDLED };
    promotion = { ...promotion, status: 'ACCEPTED', actionNote: '확인했습니다.', ...HANDLED };
    succession = { ...succession, status: 'APPROVED', actionNote: '확인했습니다.', ...HANDLED };
    renderPage(page);

    expect(await screen.findByText('총동연 관리자 (ID: 1)')).toBeInTheDocument();
    [badge, '2026.12.27 11:00', '확인했습니다.'].forEach((text) => expect(screen.getByText(text)).toBeInTheDocument());
    expect(screen.queryByRole('region')).not.toBeInTheDocument();
  });

  it('홍보 요청 — 제안 배너 원본과 제안 링크를 새 탭으로 연다', async () => {
    promotion = {
      ...promotion,
      suggestedBannerImageUrl: 'https://example.com/banner.png',
      suggestedLinkUrl: 'https://example.com/concert',
    };
    renderPage(<AdminPromotionRequestDetailPage requestId={3} />);

    const original = await screen.findByRole('link', { name: '원본 보기' });
    const suggestedLink = screen.getByRole('link', { name: 'https://example.com/concert' });
    expect(original).toHaveAttribute('href', 'https://example.com/banner.png');
    expect(suggestedLink).toHaveAttribute('href', 'https://example.com/concert');
    [original, suggestedLink].forEach((link) => {
      expect(link).toHaveAttribute('target', '_blank');
      expect(link).toHaveAttribute('rel', 'noopener noreferrer');
    });
  });

  it('홍보 요청 — 안전하지 않은 제안 주소는 링크로 만들지 않는다', async () => {
    renderPage(<AdminPromotionRequestDetailPage requestId={3} />);

    expect(await screen.findByText('javascript:alert(1)')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /javascript/ })).not.toBeInTheDocument();
  });

  it.each([
    { name: '신고', page: <AdminReportDetailPage reportId={2} />, trigger: '신고 처리', choice: '기각', submit: '기각으로 처리', path: '/admin/reports/2', status: 'DISMISSED', head: '신고 #2 · 2026.06.06 09:30 기각' },
    { name: '홍보 요청', page: <AdminPromotionRequestDetailPage requestId={3} />, trigger: '요청 처리', choice: '수락', submit: '수락으로 처리', path: '/admin/promotion-requests/3', status: 'ACCEPTED', head: '요청 #3 · 2026.12.26 14:00 수락' },
    { name: '회장 승계', page: <AdminSuccessionDetailPage requestId={4} />, trigger: '요청 처리', choice: '거절', submit: '거절로 처리', path: '/admin/leader-succession-requests/4', status: 'REJECTED', head: '요청 #4 · 2026.12.26 10:00 거절' },
  ])('$name — 결과와 메모를 보내고, 바가 사라지면 바뀐 상태가 적힌 첫 줄로 초점이 간다', async ({ page, trigger, choice, submit, path, status, head }) => {
    const user = userEvent.setup();
    renderPage(page);
    const sheet = await openSheet(user, trigger);

    await user.click(sheet.getByRole('radio', { name: choice }));
    await user.type(sheet.getByRole('textbox', { name: /처리 메모/ }), '  확인했습니다  ');
    await user.click(sheet.getByRole('button', { name: submit }));

    await waitFor(() => expect(screen.queryByRole('region')).not.toBeInTheDocument());
    expect(decisions).toEqual([{ path, body: { status, actionNote: '확인했습니다' } }]);
    // 초점이 body 로 떨어져도 body 안에는 같은 글자가 있다 — body 가 아닌지 먼저 본다.
    await waitFor(() => expect(document.body).not.toHaveFocus());
    expect(document.activeElement).toHaveTextContent(head);
  });

  it('창이 막 열렸을 때의 확정과 취소는 무시한다 — 고정 바를 두 번 두드려도 처리되거나 닫히지 않는다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminReportDetailPage reportId={2} />);
    await user.click(await screen.findByRole('button', { name: '신고 처리' }));
    const submitButton = await screen.findByRole('button', { name: '해결로 처리' });

    await user.click(submitButton);
    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(decisions).toEqual([]);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    passDoubleTapWindow();
    await user.click(submitButton);
    await waitFor(() => expect(decisions).toEqual([{ path: '/admin/reports/2', body: { status: 'RESOLVED' } }]));
  });

  it('실패하면 까닭을 시트 안에 보이고, 화면 폭이 바뀌어도 고른 결과와 메모가 남는다', async () => {
    server.use(
      http.patch('*/admin/reports/2', () =>
        HttpResponse.json({ ok: false, message: '이미 처리된 신고입니다.', data: null }, { status: 409 }),
      ),
    );
    const user = userEvent.setup();
    renderPage(<AdminReportDetailPage reportId={2} />);
    const sheet = await openSheet(user, '신고 처리');
    await user.click(sheet.getByRole('radio', { name: '기각' }));
    await user.type(sheet.getByRole('textbox', { name: /처리 메모/ }), '중복 신고');
    await user.click(sheet.getByRole('button', { name: '기각으로 처리' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('이미 처리된 신고입니다.');

    resizeTo(true);

    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByRole('radio', { name: '기각' })).toBeChecked();
    expect(dialog.getByRole('textbox', { name: /처리 메모/ })).toHaveValue('중복 신고');
    expect(dialog.getByRole('alert')).toBeInTheDocument();
  });

  it('신고 처리 창에는 메모가 그대로 보인다는 안내가 없다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminReportDetailPage reportId={2} />);
    const sheet = await openSheet(user, '신고 처리');

    expect(sheet.queryByText(/그대로 보여요/)).not.toBeInTheDocument();
    expect(sheet.getByRole('textbox', { name: /처리 메모/ })).not.toHaveAccessibleDescription();
  });
});
