import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { AdminUserDetail, AdminUserSearchResult } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { AdminUserCountsSummary } from '@/app/admin/users/_components/AdminUserKpis';
import { AdminUsersPage } from '@/app/admin/users/_pages/AdminUsersPage';

const { navigation } = vi.hoisted(() => ({ navigation: { search: '', replace: vi.fn() } }));
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(navigation.search),
  usePathname: () => '/admin/users',
  useRouter: () => ({ push: vi.fn(), replace: navigation.replace, prefetch: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** 회원 관리의 모바일(768px 미만) 모양 — 카드 목록·알약 건수·헤더 요약·막 열린 창. 표와 조치는 admin-users.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

const makeUser = (overrides: Partial<AdminUserSearchResult> = {}): AdminUserSearchResult => ({
  id: 2, studentId: '20269100', name: '한도윤', role: 'STUDENT', grade: 'JUNIOR', college: 'IT_ENGINEERING',
  major: '컴퓨터정보공학부', status: 'ACTIVE', ...overrides,
});
const makeDetail = (): AdminUserDetail => ({
  ...makeUser(), maskedPhone: '010-****-3333', phoneVerified: true, phoneVerifiedAt: null,
  status: suspendedCount > 1 ? 'SUSPENDED' : 'ACTIVE',
  createdAt: '2026-03-02T00:00:00Z', lastLoginAt: null, adminNote: '', adminNoteUpdatedAt: null,
  adminNoteUpdatedBy: null, recentActions: [], roleChangeAllowed: true,
  clubs: [{ clubId: 11, clubName: '새벽별', role: 'MEMBER', joinedAt: '2026-03-10T00:00:00Z' }],
});

/** 서버가 모르는 값을 줄 때도 보려고 형식을 묶지 않는다. */
let users: unknown[] = [];
let suspendedCount = 1;
let countRequests: string[] = [];
let actions: Array<{ path: string; body: unknown }> = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();

const server = setupServer(
  http.get('*/admin/users', ({ request }) => {
    const { search, searchParams } = new URL(request.url);
    if (searchParams.get('size') === '1') {
      countRequests.push(search);
      const totalElements = searchParams.get('status') === 'SUSPENDED' ? suspendedCount : 3012;
      return json({ content: [], page: 0, size: 1, totalElements, totalPages: totalElements, hasNext: false });
    }
    return json({ content: users, page: 0, size: 20, totalElements: 45, totalPages: 3, hasNext: true });
  }),
  http.get('*/admin/users/2', () => json(makeDetail())),
  http.get('*/admin/users/2/phone', () => {
    actions.push({ path: 'phone', body: null });
    return json({ phone: '010-1234-3333' });
  }),
  http.patch('*/admin/users/2/status', async ({ request }) => {
    actions.push({ path: 'status', body: await request.json() });
    suspendedCount = 2;
    return json(null);
  }),
  http.post('*/admin/users/2/force-logout', () => {
    actions.push({ path: 'force-logout', body: null });
    return json(null);
  }),
  http.patch('*/admin/users/2/role', async ({ request }) => {
    actions.push({ path: 'role', body: await request.json() });
    return json(null);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 막 열린 창은 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00+09:00') });
  users = [makeUser()];
  suspendedCount = 1;
  countRequests = [];
  actions = [];
  isDesktop = false;
  navigation.search = '';
  navigation.replace.mockClear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  // 내려간 창이 남긴 '누름 삼키기' 는 때가 지난 뒤 첫 누름에서 떨어진다 — 시계를 되감는 다음 테스트로 넘기지 않는다.
  cleanup();
  passDoubleTapWindow();
  fireEvent.click(document.body);
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

/** 헤더 요약과 화면은 다른 곳에 그려지지만 캐시는 하나다 — 앱처럼 함께 그려 요청 수를 본다. */
const renderPage = () =>
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <p data-testid="header-summary">
            <AdminUserCountsSummary />
          </p>
          <AdminUsersPage />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const resizeTo = (desktop: boolean) => {
  isDesktop = desktop;
  act(() => widthListeners.forEach((notify) => notify()));
};
const pressOutside = async () => {
  // Radix 는 열린 다음 틱부터 바깥 누름을 듣는다 — 기다리지 않으면 막지 않아도 통과한다.
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  fireEvent.pointerDown(document.body);
};
const openSheet = async () => {
  const user = userEvent.setup();
  const trigger = await screen.findByRole('button', { name: '한도윤 상세' });
  await user.click(trigger);
  await screen.findByText('위험 작업');
  return { user, trigger, sheet: screen.getByRole('dialog', { name: '회원 상세' }) };
};

describe('회원 목록 — 모바일', () => {
  it('표 대신 카드에 값을 모으고, 정상·학생은 적지 않으며 모르는 역할은 원문으로 보인다', async () => {
    users = [
      makeUser(),
      makeUser({ id: 3, name: '박도현', role: 'ADMIN', status: 'SUSPENDED' }),
      { ...makeUser({ id: 4, name: '최유나' }), role: 'AUDITOR', major: ' ', grade: null },
    ];
    renderPage();

    const cards = await screen.findAllByRole('button', { name: / 상세$/ });
    const [plain, admin, unknown] = cards.map((button) => button.closest('li'));
    expect(plain?.textContent).toBe('한한도윤컴퓨터정보공학부 3학년20269100 · IT·공과대학');
    expect(admin?.textContent).toContain('이용 정지관리자');
    // 학과도 학년도 없으면 그 줄을 빼고, 기본값이 아닌 역할은 이름을 몰라도 적는다.
    expect(unknown?.textContent).toBe('최최유나AUDITOR20269100 · IT·공과대학');
    expect(unknown?.querySelectorAll('p')).toHaveLength(2);
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    expect(screen.getByRole('navigation', { name: '회원 목록 페이지' })).toBeInTheDocument();
  });

  it('건수는 헤더와 알약이 함께 쓰고 조회는 둘뿐이다', async () => {
    renderPage();

    expect(await screen.findByRole('button', { name: '전체 3,012' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: '이용 정지 1' })).toBeInTheDocument();
    expect(screen.getByTestId('header-summary')).toHaveTextContent('전체 3,012명 · 이용 정지 1명');
    expect(countRequests).toHaveLength(2);

    resizeTo(true);
    expect(screen.getByRole('button', { name: '이용 정지' })).toBeInTheDocument();
  });

  it.each<[string, () => void]>([
    ['관리자만 볼 때', () => { navigation.search = 'role=ADMIN'; }],
    ['검색할 때', () => fireEvent.change(screen.getByRole('searchbox'), { target: { value: '한도' } })],
  ])('%s는 목록과 어긋나는 알약 건수를 떼고 헤더에만 남긴다', async (label, filter) => {
    if (label === '관리자만 볼 때') filter();
    renderPage();
    await waitFor(() => expect(screen.getByTestId('header-summary')).toHaveTextContent('전체 3,012명'));
    if (label === '검색할 때') filter();

    expect(await screen.findByRole('button', { name: '전체' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '이용 정지' })).toBeInTheDocument();
  });

  it('정지 회원이 없으면 없음, 못 가져온 건수는 0 이 아니라 — 로 적는다', async () => {
    suspendedCount = 0;
    renderPage();
    await waitFor(() => expect(screen.getByTestId('header-summary')).toHaveTextContent('전체 3,012명 · 이용 정지 없음'));
    expect(screen.getByRole('button', { name: '이용 정지' })).toBeInTheDocument();
    cleanup();

    server.use(
      http.get('*/admin/users', ({ request }) =>
        new URL(request.url).searchParams.get('status') === 'SUSPENDED'
          ? HttpResponse.json({ ok: false, message: '오류', data: null }, { status: 400 })
          : json({ content: users, page: 0, size: 20, totalElements: 3012, totalPages: 1, hasNext: false }),
      ),
    );
    renderPage();
    await waitFor(() => expect(screen.getByTestId('header-summary')).toHaveTextContent('전체 3,012명 · 이용 정지 —'));
  });

  it('상태와 관리자만 알약, 쪽수는 주소로 간다', async () => {
    const user = userEvent.setup();
    renderPage();
    await user.click(await screen.findByRole('button', { name: '이용 정지 1' }));
    expect(navigation.replace).toHaveBeenLastCalledWith('/admin/users?status=SUSPENDED', { scroll: false });
    await user.click(screen.getByRole('button', { name: '관리자만' }));
    expect(navigation.replace).toHaveBeenLastCalledWith('/admin/users?role=ADMIN', { scroll: false });
    await user.click(screen.getByRole('button', { name: '다음' }));
    expect(navigation.replace).toHaveBeenLastCalledWith('/admin/users?page=2', { scroll: false });
  });
});

describe('회원 상세 시트 — 모바일', () => {
  it('막 열린 시트에서는 번호 확인·동아리 링크·닫기·바깥이 눌리지 않는다', async () => {
    renderPage();
    const { sheet, trigger } = await openSheet();
    const revealPhone = within(sheet).getByRole('button', { name: '번호 확인' });

    fireEvent.click(revealPhone);
    // 링크는 이동까지 막혀야 한다 — fireEvent 는 preventDefault 되면 false 를 돌려준다.
    expect(fireEvent.click(within(sheet).getByRole('link', { name: /새벽별/ }))).toBe(false);
    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await pressOutside();
    expect(screen.getByRole('dialog', { name: '회원 상세' })).toBeInTheDocument();
    expect(revealPhone).toBeEnabled();

    passDoubleTapWindow();
    expect(actions).toHaveLength(0);
    fireEvent.click(revealPhone);
    expect(await within(sheet).findByText('010-1234-3333')).toBeInTheDocument();
    expect(actions).toEqual([{ path: 'phone', body: null }]);

    fireEvent.click(within(sheet).getByRole('button', { name: '닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it.each<[string, string, string]>([
    ['로그아웃', '강제 로그아웃', '강제 로그아웃'],
    ['계정 정지', '계정을 정지할까요?', '계정 정지'],
    ['관리자로 지정', '관리자로 지정', '관리자로 지정'],
  ])('%s 확인 창은 막 열렸을 때 두 번 눌러도 나가지 않는다', async (triggerName, title, confirmName) => {
    renderPage();
    const { user, sheet } = await openSheet();
    passDoubleTapWindow();
    await user.click(within(sheet).getByRole('button', { name: triggerName }));
    const dialog = await screen.findByRole('dialog', { name: title });
    const reason = within(dialog).queryByRole('textbox');
    if (reason) fireEvent.change(reason, { target: { value: '신고 누적' } });

    fireEvent.click(within(dialog).getByRole('button', { name: confirmName }));
    fireEvent.click(within(dialog).getByRole('button', { name: '취소' }));
    await pressOutside();
    expect(screen.getByRole('dialog', { name: title })).toBeInTheDocument();
    // 나갔다면 보내는 중이라 꺼져 있다 — 요청이 도착하는 때와 무관하게 가른다.
    expect(within(dialog).getByRole('button', { name: confirmName })).toBeEnabled();
    expect(actions).toHaveLength(0);

    passDoubleTapWindow();
    fireEvent.click(within(dialog).getByRole('button', { name: confirmName }));
    await waitFor(() => expect(actions).toHaveLength(1));
  });

  it('화면을 돌려도 적던 메모와 사유가 남고, 정지하면 헤더와 알약의 건수가 바뀐다', async () => {
    renderPage();
    const { user, sheet } = await openSheet();
    passDoubleTapWindow();
    await user.type(within(sheet).getByRole('textbox', { name: '관리자 메모' }), '통화함');
    await user.click(within(sheet).getByRole('button', { name: '계정 정지' }));
    const dialog = await screen.findByRole('dialog', { name: '계정을 정지할까요?' });
    await user.type(within(dialog).getByRole('textbox', { name: '정지 사유' }), '신고 누적');

    resizeTo(true);
    resizeTo(false);
    expect(within(dialog).getByRole('textbox', { name: '정지 사유' })).toHaveValue('신고 누적');
    expect(within(sheet).getByLabelText('관리자 메모')).toHaveValue('통화함');

    passDoubleTapWindow();
    fireEvent.click(within(dialog).getByRole('button', { name: '계정 정지' }));
    await waitFor(() => expect(actions).toEqual([{ path: 'status', body: { status: 'SUSPENDED', reason: '신고 누적' } }]));
    await waitFor(() => expect(screen.getByTestId('header-summary')).toHaveTextContent('이용 정지 2명'));
    expect(screen.getByText('이용 정지 2')).toBeInTheDocument();
  });
});
