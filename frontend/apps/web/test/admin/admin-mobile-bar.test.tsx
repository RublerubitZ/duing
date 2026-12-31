import { act, render as rtlRender, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ComponentType, ReactElement, ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { ApiError, NETWORK_ERROR_MESSAGE, createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { useAuthStore } from '@duing/stores';

import { AdminMobileBar } from '@/app/admin/_components/AdminMobileBar';
import { AdminBankMatchingPage } from '@/app/admin/bank-matching/_pages/AdminBankMatchingPage';
import { AdminFaqListPage } from '@/app/admin/faqs/_pages/AdminFaqListPage';
import { AdminFeesPage } from '@/app/admin/fees/_pages/AdminFeesPage';
import { AdminGlobalEventsListPage } from '@/app/admin/global-events/_pages/AdminGlobalEventsListPage';
import { AdminNoticesListPage } from '@/app/admin/notices/_pages/AdminNoticesListPage';
import { AdminPromotionsListPage } from '@/app/admin/promotions/_pages/AdminPromotionsListPage';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { SESSION_USER_KEY } from '@/app/_lib/authBoot';
import { ADMIN_SECTIONS } from '@/app/admin/_lib/adminSections';

// 로그아웃 실패 문구 — 리터럴로 적는다(상수를 import 하면 문구가 바뀌어도 통과한다).
const SWITCHED_TEXT = '다른 탭에서 로그인 상태가 바뀌었어요. 이 화면에서는 저장되지 않아요.';
const ENDED_TEXT = '로그아웃되었어요. 이 화면에서는 저장되지 않아요.';
const LOGOUT_BLOCKED_TEXT =
  '로그아웃하지 못했어요. 다른 탭에서 로그인 상태가 바뀌었어요 — 새로고침한 뒤 다시 로그아웃해주세요.';
const OFFLINE_LOGOUT_TEXT = '로그아웃하지 못했습니다. 네트워크 연결 후 다시 시도해 주세요.';
const mockUsePathname = vi.fn(() => '/admin');
let searchParams = '';
vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
  useSearchParams: () => new URLSearchParams(searchParams),
  useRouter: () => ({ replace: vi.fn(), push: vi.fn() }),
}));
// replace 는 DOM 에 남지 않으므로 data 속성으로 드러낸다(값이 없으면 Next 기본값처럼 false).
vi.mock('next/link', () => ({
  default: ({
    href,
    replace,
    children,
    ...rest
  }: {
    href: string;
    replace?: boolean;
    children: ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} data-replace={String(replace === true)} {...rest}>
      {children}
    </a>
  ),
}));

// 로그아웃 훅만 바꿔 끼운다 — 실제 훅은 세션 저장소 정리까지 해서 이 테스트 환경에서는 끝나지 않는다(저장소 미구성).
// 이 화면이 책임지는 것은 "훅을 부르고, 끝나면 홈으로 하드 이동한다" 이다.
const logoutSpy = vi.fn(async () => {});
vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useLogout: () => logoutSpy,
}));

// 드로어의 메뉴 배지·이름·알림 종이 조회하는 것들.
const server = setupServer(
  http.get('*/admin/pending-counts', () => HttpResponse.json({ ok: true, data: {}, message: null })),
  http.get('*/users/me', () =>
    HttpResponse.json({ ok: true, data: { id: 1, name: '김총무', role: 'ADMIN' }, message: null }),
  ),
  http.get('*/notifications/unread-count', () => HttpResponse.json({ ok: true, data: { count: 2 }, message: null })),
  // 회원 관리 헤더의 요약.
  http.get('*/admin/users', () => HttpResponse.json({ ok: true, data: { content: [], totalElements: 1 }, message: null })),
);
// 로그아웃 후 이동은 window.location.replace(하드 이동)다 — jsdom 은 Location 을 재정의할 수 없어 전역을 스텁한다.
const hardReplaceSpy = vi.fn();
beforeAll(() => {
  server.listen({ onUnhandledRequest: 'error' });
  vi.stubGlobal('location', { ...window.location, replace: hardReplaceSpy });
});
afterEach(() => {
  vi.useRealTimers();
  // 되돌리는 전역은 이것뿐이다 — unstubAllGlobals 는 location 까지 되돌린다.
  vi.stubGlobal('matchMedia', undefined);
  server.resetHandlers();
  logoutSpy.mockClear();
  hardReplaceSpy.mockClear();
  window.localStorage.removeItem(SESSION_USER_KEY);
  useAuthStore.setState(useAuthStore.getInitialState(), true);
});
afterAll(() => {
  server.close();
  vi.unstubAllGlobals();
});
beforeEach(() => {
  mockUsePathname.mockReturnValue('/admin');
  searchParams = '';
});

const FEE_DASHBOARD = {
  clubCount: 22, feeUsingClubCount: 2, totalBilled: 135000, totalPaid: 23800, totalOutstanding: 111200, collectionRate: 16.5,
  openOpinionCount: 0,
  recentActivity: { since: '2026-12-29T00:00:00', eventCounts: {}, newOpinionCount: 0 },
};

/** 휴대폰 폭 — jsdom 은 matchMedia 가 없어 기본이 데스크탑이다. */
const stubPhoneWidth = () =>
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
function render(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return rtlRender(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>{ui}</ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>,
  );
}

describe('AdminMobileBar', () => {
  it.each([
    ['/admin', '대시보드', null],
    ['/admin/clubs/3', '동아리 상세', '/admin/clubs'],
    ['/admin/clubs/3/member-history', '동아리 권한 변경 이력', '/admin/clubs/3'],
  ])('%s 의 화면 이름은 %s, 뒤로는 %s 다', (pathname, title, back) => {
    mockUsePathname.mockReturnValue(pathname);
    render(<AdminMobileBar />);
    expect(screen.getByText('총동연 관리자')).toBeInTheDocument();
    expect(screen.getByText(title)).toBeInTheDocument();
    const backLink = screen.queryByRole('link', { name: '뒤로' });
    if (back === null) expect(backLink).not.toBeInTheDocument();
    else expect(backLink).toHaveAttribute('href', back);
  });

  it('이동 탭은 같은 묶음의 메뉴 전부이고 처리 대기 건수를 붙인다', async () => {
    server.use(
      http.get('*/admin/pending-counts', () =>
        HttpResponse.json({ ok: true, data: { clubApproval: 4, facilityBooking: 0 }, message: null }),
      ),
    );
    mockUsePathname.mockReturnValue('/admin/clubs');
    render(<AdminMobileBar />);
    const tabs = within(screen.getByRole('navigation', { name: '동아리 화면 이동' }));
    expect(await tabs.findByRole('link', { name: /^동아리\s*4\s*건 처리 대기$/ })).toHaveAttribute('aria-current', 'page');
    expect(tabs.getAllByRole('link').map((tab) => tab.getAttribute('href'))).toEqual(
      ADMIN_SECTIONS.filter((section) => section.group === '동아리').map((section) => section.href),
    );
    expect(tabs.getAllByText(/건 처리 대기/)).toHaveLength(1);
  });

  it.each(['/admin', '/admin/weekly-briefing', '/admin/clubs/3'])('%s 에는 이동 탭이 없다', (pathname) => {
    mockUsePathname.mockReturnValue(pathname);
    render(<AdminMobileBar />);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('제출 목록 상세의 뒤로는 제출 상태를 따른다 — 진행 중이면 제출 대기 탭', async () => {
    server.use(
      http.get('*/admin/facility-bookings/submission/7', () =>
        HttpResponse.json({
          ok: true,
          data: { batch: { batchId: 7, completed: false, cancelled: false }, bookings: [], audits: [] },
          message: null,
        }),
      ),
    );
    mockUsePathname.mockReturnValue('/admin/facility-bookings/submission/7');
    render(<AdminMobileBar />);
    // 받기 전에는 제출 이력, 받은 뒤에 갈린다.
    expect(screen.getByRole('link', { name: '뒤로' })).toHaveAttribute('href', '/admin/facility-bookings?tab=archive');
    await waitFor(() =>
      expect(screen.getByRole('link', { name: '뒤로' })).toHaveAttribute('href', '/admin/facility-bookings?tab=ready'),
    );
  });

  it('제출 목록 번호가 잘못된 주소면 조회하지 않고 제출 이력으로 돌아간다', () => {
    // 처리기를 두지 않았으므로 조회하면 MSW 가 실패시킨다.
    mockUsePathname.mockReturnValue('/admin/facility-bookings/submission/abc');
    render(<AdminMobileBar />);
    expect(screen.getByRole('link', { name: '뒤로' })).toHaveAttribute('href', '/admin/facility-bookings?tab=archive');
  });

  it('로그인 상태면 상단 바가 알림 종을 맡는다 — 콘솔에는 사이트 상단바가 없다', async () => {
    useAuthStore.setState({ status: 'authenticated', isVerified: true, user: null });
    render(<AdminMobileBar />);
    await waitFor(() =>
      expect(screen.getByRole('link', { name: '알림 2개' })).toHaveAttribute('href', '/notifications'),
    );
  });

  it('드로어 아래에 내 이름(마이페이지)·홈으로·로그아웃이 있고, 로그아웃하면 홈으로 하드 이동한다', async () => {
    useAuthStore.setState({ status: 'authenticated', isVerified: true, user: null });
    const user = userEvent.setup();
    render(<AdminMobileBar />);

    await user.click(screen.getByRole('button', { name: '관리 메뉴 열기' }));
    const drawer = within(await screen.findByRole('dialog', { name: '관리 메뉴' }));
    expect(await drawer.findByRole('link', { name: /김총무/ })).toHaveAttribute('href', '/me');
    expect(drawer.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/');

    await user.click(drawer.getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/'));
    expect(logoutSpy).toHaveBeenCalledTimes(1);
  });

  // 다른 탭 때문에 막혔으면 누를 때의 표지로 고른 문구(비면 로그아웃됨, 사용자가 있으면 못 함), 진짜 오프라인이면 지금 문구 그대로.
  // 표지는 로그아웃을 누를 때의 공유 표지 — 막혔으면 그 값으로 다시 판정한다(사용자가 있으면 로그아웃되지 않았다).
  it.each<[string, string, string | null, string]>([
    ['다른 탭의 계정 전환으로 막힘(표지에 다른 사용자)', SWITCHED_TEXT, '2', LOGOUT_BLOCKED_TEXT],
    ['다른 탭의 로그아웃·만료로 막힘(표지 없음)', ENDED_TEXT, null, ENDED_TEXT],
    ['로그아웃으로 막힌 뒤 다른 탭이 다시 로그인(표지에 사용자)', ENDED_TEXT, '3', LOGOUT_BLOCKED_TEXT],
    ['진짜 오프라인(표지 그대로)', NETWORK_ERROR_MESSAGE, '1', OFFLINE_LOGOUT_TEXT],
  ])('드로어 로그아웃 실패 문구 — %s', async (_label, rejectedMessage, sharedSessionUser, expectedToast) => {
    useAuthStore.setState({ status: 'authenticated', isVerified: true, user: null });
    if (sharedSessionUser !== null) window.localStorage.setItem(SESSION_USER_KEY, sharedSessionUser);
    logoutSpy.mockRejectedValueOnce(new ApiError(0, rejectedMessage, undefined, 'NETWORK'));
    // 기본 시간(5초)을 흘려 토스트가 남는지 본다 — 실제 시간도 흐르게 둬 userEvent·findBy 대기는 그대로 돈다.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    render(<AdminMobileBar />);

    await user.click(screen.getByRole('button', { name: '관리 메뉴 열기' }));
    const drawer = within(await screen.findByRole('dialog', { name: '관리 메뉴' }));
    await user.click(drawer.getByRole('button', { name: '로그아웃' }));

    expect(await screen.findByText(expectedToast)).toBeInTheDocument();
    expect(hardReplaceSpy).not.toHaveBeenCalled();
    // 막혔으면 '로그아웃하지 못했습니다' 는 뜨지 않는다(오프라인 행은 그 문구 하나).
    expect(screen.queryAllByText(/로그아웃하지 못했습니다/)).toHaveLength(
      expectedToast === OFFLINE_LOGOUT_TEXT ? 1 : 0,
    );
    // 막혔으면 닫을 때까지 남고(공용 기기에서 '못 했다' 가 사라지지 않게), 막히지 않은 실패는 기본 시간 뒤 닫힌다.
    act(() => vi.advanceTimersByTime(6_000));
    expect(screen.queryAllByText(expectedToast)).toHaveLength(expectedToast === OFFLINE_LOGOUT_TEXT ? 0 : 1);
  });

  // 드로어도 같은 내비 본문(AdminNavContent)을 그린다 — 사이드바 테스트와 같은 표로 배선을 고정한다.
  it.each<[string, string | RegExp, 'true' | 'false']>([
    ['/admin/weekly-briefing', '주간 브리핑', 'true'],
    ['/admin', '주간 브리핑', 'false'],
    ['/admin/weekly-briefing/print', '주간 브리핑', 'false'],
    ['/admin', '대시보드', 'true'],
    ['/admin/clubs', /동아리 관리/, 'false'],
  ])('드로어 — %s 에서 %s 메뉴의 replace 는 %s 다', async (pathname, linkName, expectedReplace) => {
    mockUsePathname.mockReturnValue(pathname);
    const user = userEvent.setup();
    render(<AdminMobileBar />);

    await user.click(screen.getByRole('button', { name: '관리 메뉴 열기' }));
    const drawer = within(await screen.findByRole('dialog', { name: '관리 메뉴' }));
    expect(drawer.getByRole('link', { name: linkName })).toHaveAttribute('data-replace', expectedReplace);
  });

  it.each<[string, Record<string, number>, string]>([
    ['있으면 건수', { clubApproval: 3 }, '승인 대기 3건'],
    ['없으면 없음', { clubApproval: 0 }, '승인 대기 없음'],
  ])('동아리 관리 헤더 — 승인 대기가 %s을 적고 새 동아리로 가는 버튼을 둔다', async (_label, counts, summary) => {
    server.use(http.get('*/admin/pending-counts', () => HttpResponse.json({ ok: true, data: counts, message: null })));
    mockUsePathname.mockReturnValue('/admin/clubs');
    render(<AdminMobileBar />);

    expect(await screen.findByText(summary)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '새 동아리' })).toHaveAttribute('href', '/admin/clubs/new');
  });

  it.each<[string, Record<string, number>, string]>([
    ['/admin/facility-bookings', { facilityBooking: 4 }, '처리 대기 4건'],
    ['/admin/recruitments', { stalePendingRecruitment: 2 }, '7일 지난 미처리 모집 2건'],
    ['/admin/inquiries', { inquiryUnanswered: 4 }, '답변할 문의 4건'],
    ['/admin/reports', { reportUnresolved: 2 }, '처리 대기 2건'],
    ['/admin/promotion-requests', { promotionRequest: 1 }, '처리 대기 1건'],
    ['/admin/leader-succession', { leaderSuccession: 0 }, '처리 대기 없음'],
  ])('%s 헤더 — 그 메뉴의 처리 대기 건수를 요약으로 적는다', async (pathname, counts, summary) => {
    server.use(http.get('*/admin/pending-counts', () => HttpResponse.json({ ok: true, data: counts, message: null })));
    mockUsePathname.mockReturnValue(pathname);
    render(<AdminMobileBar />);

    expect(await screen.findByText(summary)).toBeInTheDocument();
  });

  it('회원 관리 헤더 — 전체와 이용 정지 건수를 적고, 다른 화면에서는 그 건수를 묻지 않는다', async () => {
    stubPhoneWidth();
    const countRequests: string[] = [];
    server.use(
      http.get('*/admin/users', ({ request }) => {
        const status = new URL(request.url).searchParams.get('status');
        countRequests.push(status ?? '전체');
        const totalElements = status === 'SUSPENDED' ? 2 : 3012;
        return HttpResponse.json({ ok: true, data: { content: [], totalElements }, message: null });
      }),
    );
    mockUsePathname.mockReturnValue('/admin/reports');
    const { unmount } = render(<AdminMobileBar />);
    await screen.findByText('총동연 관리자');
    unmount();
    expect(countRequests).toHaveLength(0);

    mockUsePathname.mockReturnValue('/admin/users');
    render(<AdminMobileBar />);
    expect(await screen.findByText('전체 3,012명 · 이용 정지 2명')).toBeInTheDocument();
    expect(countRequests.sort()).toEqual(['SUSPENDED', '전체']);
  });

  it('승인 대기 건수를 모르면 요약을 비우고, 다른 화면에는 새 동아리 버튼이 없다', async () => {
    mockUsePathname.mockReturnValue('/admin/clubs');
    const { unmount } = render(<AdminMobileBar />);
    expect(screen.getByRole('link', { name: '새 동아리' })).toBeInTheDocument();
    expect(screen.queryByText(/승인 대기/)).not.toBeInTheDocument();
    unmount();

    mockUsePathname.mockReturnValue('/admin/users');
    render(<AdminMobileBar />);
    expect(screen.queryByRole('link', { name: '새 동아리' })).not.toBeInTheDocument();
  });

  const SUMMARIES: [string, ComponentType, string, object, string][] = [
    ['/admin/notices', AdminNoticesListPage, '/admin/notices?page=0&size=20', { content: [], totalElements: 1204 }, '공지 1,204건'],
    ['/admin/faqs', AdminFaqListPage, '/admin/federation/faqs?page=0&size=20', { content: [], totalElements: 4 }, '질문 4건'],
    ['/admin/global-events', AdminGlobalEventsListPage, '/admin/global-events?page=0&size=20', { content: [], totalElements: 0 }, '이벤트 0건'],
    ['/admin/promotions', AdminPromotionsListPage, '/admin/promotions?page=0&size=20', { content: [], totalElements: 3 }, '배너 3건'],
    ['/admin/fees', AdminFeesPage, '/admin/fees/dashboard?from=2026-09-01&to=2026-09-30', FEE_DASHBOARD, '고른 기간 미수금 111,200원 · 수납률 16.5%'],
    ['/admin/bank-matching', AdminBankMatchingPage, '/admin/clubs/bank-matching', { registeredCount: 1, clubs: [] }, '자동매칭 등록 1개 동아리'],
  ];
  /** address 에만 답하고 나머지 조회는 비워 둔다. 돌려주는 배열에 address 로 온 요청이 쌓인다. */
  const answerSummary = (address: string, answer: () => Response) => {
    const asked: string[] = [];
    server.use(
      http.get('*/api/v1/*', ({ request }) => {
        const url = new URL(request.url);
        url.searchParams.sort();
        const requested = url.pathname.replace('/api/v1', '') + url.search;
        if (requested !== address) return HttpResponse.json({ ok: true, data: null, message: null });
        asked.push(requested);
        return answer();
      }),
    );
    return asked;
  };

  it.each(SUMMARIES)('%s 헤더 — 목록과 같은 조회 하나로 요약을 적는다', async (pathname, Page, address, data, summary) => {
    stubPhoneWidth();
    searchParams = pathname === '/admin/fees' ? 'period=CUSTOM&from=2026-09-01&to=2026-09-30' : '';
    const asked = answerSummary(address, () => HttpResponse.json({ ok: true, data, message: null }));
    mockUsePathname.mockReturnValue(pathname);
    render(
      <>
        <AdminMobileBar />
        <Page />
      </>,
    );

    expect((await screen.findAllByText(summary))[0]).toBeInTheDocument();
    expect(asked).toHaveLength(1);
  });

  it.each(SUMMARIES)('%s 헤더 — 데스크탑에서는 요약을 묻지 않고, 못 받으면 빈 줄로 둔다', async (pathname, _Page, address) => {
    searchParams = pathname === '/admin/fees' ? 'period=CUSTOM&from=2026-09-01&to=2026-09-30' : '';
    const asked = answerSummary(address, () => HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 }));
    mockUsePathname.mockReturnValue(pathname);
    const { unmount } = render(<AdminMobileBar />);
    await screen.findByText('총동연 관리자');
    expect(asked).toHaveLength(0);
    unmount();

    stubPhoneWidth();
    render(<AdminMobileBar />);
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(screen.queryByText(/\d건$|개 동아리|미수금/)).not.toBeInTheDocument();
  });

  it.each([
    ['', '/admin/fees/dashboard?from=2026-09-01', '이번 학기 미수금 111,200원 · 수납률 16.5%'],
    ['period=PREV_SEMESTER', '/admin/fees/dashboard?from=2026-03-01&to=2026-08-31', '지난 학기 미수금 111,200원 · 수납률 16.5%'],
    ['period=ALL', '/admin/fees/dashboard', '전체 미수금 111,200원 · 수납률 16.5%'],
    // 날짜를 둘 다 비운 직접 선택은 구간이 없어 전체 금액이다.
    ['period=CUSTOM', '/admin/fees/dashboard', '전체 미수금 111,200원 · 수납률 16.5%'],
  ])('회비 감사 헤더 — 주소가 "%s" 면 그 기간의 이름을 앞에 붙인다', async (search, address, summary) => {
    stubPhoneWidth();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00+09:00') });
    searchParams = search;
    answerSummary(address, () => HttpResponse.json({ ok: true, data: FEE_DASHBOARD, message: null }));
    mockUsePathname.mockReturnValue('/admin/fees');
    render(<AdminMobileBar />);
    expect(await screen.findByText(summary)).toBeInTheDocument();
  });

  it('회비 감사 헤더 — 청구가 없으면 수납률을 적지 않는다', async () => {
    stubPhoneWidth();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00+09:00') });
    answerSummary('/admin/fees/dashboard?from=2026-09-01', () =>
      HttpResponse.json({
        ok: true,
        data: { ...FEE_DASHBOARD, totalBilled: 0, totalPaid: 0, totalOutstanding: 0, collectionRate: 0 },
        message: null,
      }),
    );
    mockUsePathname.mockReturnValue('/admin/fees');
    render(<AdminMobileBar />);
    expect(await screen.findByText('이번 학기 미수금 0원')).toBeInTheDocument();
  });

  it.each([
    ['tab=bills', '/admin/fees'],
    ['period=PREV_SEMESTER&tab=bills', '/admin/fees?period=PREV_SEMESTER'],
    ['period=CUSTOM&from=2026-04-01&to=2026-04-30', '/admin/fees?period=CUSTOM&from=2026-04-01&to=2026-04-30'],
  ])('회비 감사 상세의 뒤로는 고른 기간만 싣는다 — "%s"', (search, href) => {
    searchParams = search;
    mockUsePathname.mockReturnValue('/admin/fees/3');
    render(<AdminMobileBar />);
    expect(screen.getByText('회비 감사 상세')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '뒤로' })).toHaveAttribute('href', href);
  });

  it('자동매칭 헤더 — 옛 서버가 등록 수를 주지 않으면 0개라고 적지 않는다', async () => {
    stubPhoneWidth();
    const asked = answerSummary('/admin/clubs/bank-matching', () => HttpResponse.json({ ok: true, data: { clubs: [] }, message: null }));
    mockUsePathname.mockReturnValue('/admin/bank-matching');
    render(<AdminMobileBar />);
    await waitFor(() => expect(asked).toHaveLength(1));
    expect(screen.queryByText(/개 동아리/)).not.toBeInTheDocument();
  });

  it('대시보드 헤더 — 오늘 날짜와 처리 대기 건수', async () => {
    stubPhoneWidth();
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
    server.use(
      http.get('*/admin/pending-counts', () => HttpResponse.json({ ok: true, data: { totalPendingCount: 8 }, message: null })),
    );
    render(<AdminMobileBar />);
    expect(await screen.findByText('처리 대기 8건')).toBeInTheDocument();
    expect(screen.getByText('12월 29일 화요일')).toBeInTheDocument();
  });

  it.each([
    ['/admin/notices', '새 공지', '/admin/notices/new'],
    ['/admin/faqs', '새 FAQ', '/admin/faqs/new'],
    ['/admin/global-events', '새 이벤트', '/admin/global-events/new'],
    ['/admin/promotions', '배너 등록', '/admin/promotions/new'],
  ])('%s 헤더 — %s 버튼', (pathname, name, href) => {
    mockUsePathname.mockReturnValue(pathname);
    render(<AdminMobileBar />);
    expect(screen.getByRole('link', { name })).toHaveAttribute('href', href);
  });
});
