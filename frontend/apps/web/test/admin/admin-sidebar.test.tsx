import { describe, it, expect, beforeAll, afterAll, afterEach, beforeEach, onTestFinished, vi } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import { setStorage } from '@duing/storage';
import { useAuthStore } from '@duing/stores';
import type { AdminPendingCounts } from '@duing/types';

import { AdminSidebar } from '@/app/admin/_components/AdminSidebar';
import { ADMIN_SECTIONS } from '@/app/admin/_lib/adminSections';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';

/* ── 모듈 모킹 ─────────────────────────────────────────────── */
const mockUsePathname = vi.fn(() => '/admin');
vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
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
vi.mock('next/image', () => ({
  default: ({ alt }: { alt: string }) => <span>{alt}</span>,
}));

/* ── 테스트 데이터 ───────────────────────────────────────────── */
const COUNTS: AdminPendingCounts = {
  clubApproval: 4,
  facilityBooking: 3,
  inquiryUnanswered: 7,
  promotionRequest: 2,
  reportUnresolved: 5,
  leaderSuccession: 0,
  stalePendingRecruitment: 6,
  totalPendingCount: 27,
};

const server = setupServer(
  http.get('*/admin/pending-counts', () =>
    HttpResponse.json({ ok: true, data: COUNTS, message: null }),
  ),
);
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  window.localStorage.clear();
  useAuthStore.setState(useAuthStore.getInitialState(), true);
});
afterAll(() => server.close());
beforeEach(() => mockUsePathname.mockReturnValue('/admin'));

// 저장하지 않은 입력이 있는 화면을 흉내 낸다.
function DirtyForm() {
  return useUnsavedChangesGuard(true).leaveDialog;
}

function renderSidebar(page: ReactNode = null) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <ToastProvider>
          <AdminSidebar />
          {page}
        </ToastProvider>
      </QueryClientProvider>
    </ApiClientProvider>,
  );
}

describe('AdminSidebar', () => {
  it('대시보드와 두 그룹의 메뉴가 렌더되고 현재 경로가 활성이다', async () => {
    renderSidebar();

    expect(screen.getByRole('link', { name: '대시보드' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: /동아리 관리/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /회원 관리/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /정보 확인 팝업/ })).toHaveAttribute(
      'href',
      '/admin/profile-check',
    );
    expect(screen.getByText('커뮤니티 운영')).toBeInTheDocument();
  });

  it('미처리 건수를 메뉴 뱃지로 표시하고 0건은 뱃지를 달지 않는다', async () => {
    renderSidebar();

    await waitFor(() =>
      expect(screen.getByRole('link', { name: /동아리 관리/ })).toHaveTextContent('4'),
    );
    expect(screen.getByRole('link', { name: /1:1 문의/ })).toHaveTextContent('7');

    // 회장 승계는 0건이라 숫자가 붙지 않아야 한다.
    const successionLink = screen.getByRole('link', { name: /회장 승계/ });
    expect(successionLink).not.toHaveTextContent('0');
  });

  it('모집 관리 메뉴에 오래 처리되지 않은 지원서가 있는 모집 수를 뱃지로 단다', async () => {
    renderSidebar();

    await waitFor(() =>
      expect(screen.getByRole('link', { name: /모집 관리/ })).toHaveTextContent('6'),
    );
  });

  it('접힌 부모는 자식들의 미처리 합계를 대신 표시한다', async () => {
    renderSidebar();

    // 홍보 요청 2건 + 홍보 배너 0건 = 2
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /홍보 관리/ })).toHaveTextContent('2'),
    );
    expect(screen.getByRole('button', { name: /홍보 관리/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
  });

  it('부모를 펼치면 자식 메뉴가 노출되고 URL 은 기존 경로를 유지한다', async () => {
    const user = userEvent.setup();
    renderSidebar();

    await user.click(await screen.findByRole('button', { name: /홍보 관리/ }));

    expect(screen.getByRole('link', { name: /홍보 요청/ })).toHaveAttribute(
      'href',
      '/admin/promotion-requests',
    );
    expect(screen.getByRole('link', { name: '홍보 배너' })).toHaveAttribute(
      'href',
      '/admin/promotions',
    );
    expect(screen.getByRole('link', { name: '동아리 행사' })).toHaveAttribute('href', '/admin/public-events');
  });

  it('자식 경로로 진입하면 부모가 펼쳐진 채 시작한다', async () => {
    mockUsePathname.mockReturnValue('/admin/promotion-requests');
    renderSidebar();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: /홍보 관리/ })).toHaveAttribute(
        'aria-expanded',
        'true',
      ),
    );
    expect(screen.getByRole('link', { name: /홍보 요청/ })).toHaveAttribute('aria-current', 'page');
  });

  it('하위 경로는 상위 메뉴와 활성을 공유한다', async () => {
    mockUsePathname.mockReturnValue('/admin/notices/new');
    renderSidebar();

    expect(screen.getByRole('link', { name: /공지 관리/ })).toHaveAttribute('aria-current', 'page');
  });

  it('접기 상태를 저장하고 다시 열 때 복원한다', async () => {
    const user = userEvent.setup();
    const { unmount } = renderSidebar();

    await user.click(screen.getByRole('button', { name: '사이드바 접기' }));
    expect(window.localStorage.getItem('duing:admin:sidebar-collapsed')).toBe('1');

    unmount();
    renderSidebar();

    await waitFor(() =>
      expect(screen.getByRole('button', { name: '사이드바 펼치기' })).toBeInTheDocument(),
    );
  });

  it('접힌 상태에서도 메뉴 이름과 미처리 건수를 스크린리더에 전달한다', async () => {
    const user = userEvent.setup();
    renderSidebar();

    await waitFor(() =>
      expect(screen.getByRole('link', { name: /동아리 관리/ })).toHaveTextContent('4'),
    );
    await user.click(screen.getByRole('button', { name: '사이드바 접기' }));

    // 라벨이 시각적으로 숨겨져도 접근성 이름과 건수는 남는다.
    expect(screen.getByRole('link', { name: /동아리 관리 4건 처리 대기/ })).toBeInTheDocument();
  });

  it('하단에 홈으로와 로그아웃 액션을 제공한다', () => {
    renderSidebar();

    expect(screen.getByRole('link', { name: '홈으로' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('button', { name: '로그아웃' })).toBeInTheDocument();
  });

  it('작성 중인 글이 있으면 로그아웃을 요청하기 전에 묻고, 계속 쓰기를 고르면 로그아웃하지 않는다', async () => {
    const logoutRequested = vi.fn();
    server.use(
      http.post('*/auth/logout', () => {
        logoutRequested();
        return new HttpResponse(null, { status: 204 });
      }),
    );
    // 로그아웃이 토큰을 지울 저장소.
    setStorage({ getItem: async () => null, setItem: async () => {}, removeItem: async () => {} });
    // jsdom 은 하드 이동을 구현하지 않는다.
    const hardReplaceSpy = vi.fn();
    vi.stubGlobal('location', { ...window.location, replace: hardReplaceSpy });
    onTestFinished(() => {
      vi.unstubAllGlobals();
    });
    const user = userEvent.setup();
    renderSidebar(<DirtyForm />);

    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    await user.click(await screen.findByRole('button', { name: '계속 쓰기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(logoutRequested).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    const dialog = await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    expect(logoutRequested).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/'));
    expect(logoutRequested).toHaveBeenCalledTimes(1);
    // 이미 물었으니 문서를 떠날 때 브라우저가 다시 묻지 않는다.
    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(false);
  });

  it('임시저장한 모집 글이 있으면 로그아웃하기 전에 묻고, 취소하면 글을 그대로 둔다', async () => {
    const logoutRequested = vi.fn();
    server.use(
      http.post('*/auth/logout', () => {
        logoutRequested();
        return new HttpResponse(null, { status: 503 });
      }),
    );
    window.localStorage.setItem('duing:recruitment-draft:7:1', '1');
    const user = userEvent.setup();
    renderSidebar();

    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    const dialog = await screen.findByRole('dialog', { name: '작성 중이던 모집 글이 있어요' });
    await user.click(within(dialog).getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    // 취소 답은 창이 닫힌 뒤에 온다 — 다시 눌러 창이 또 열린 때면 첫 답은 이미 처리됐다.
    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    await screen.findByRole('dialog', { name: '작성 중이던 모집 글이 있어요' });
    expect(logoutRequested).not.toHaveBeenCalled();
    expect(window.localStorage.getItem('duing:recruitment-draft:7:1')).toBe('1');
  });

  it('로그인 상태면 알림 종과 내 이름(마이페이지 링크)을 사이드바가 맡는다 — 콘솔에는 사이트 상단바가 없다', async () => {
    server.use(
      http.get('*/users/me', () => HttpResponse.json({ ok: true, data: { id: 1, name: '김총무', role: 'ADMIN' }, message: null })),
      http.get('*/notifications/unread-count', () => HttpResponse.json({ ok: true, data: { count: 3 }, message: null })),
    );
    useAuthStore.setState({ status: 'authenticated', isVerified: true, user: null });
    renderSidebar();

    const myPageLink = await screen.findByRole('link', { name: /김총무/ });
    expect(myPageLink).toHaveAttribute('href', '/me');
    // 좁은 폭용 링크와 넓은 폭용 버튼이 함께 그려지고 CSS 가 하나만 보인다 — 여기서는 둘 다 건수를 읽는지만 본다.
    await waitFor(() => expect(screen.getByRole('link', { name: '알림 3개' })).toHaveAttribute('href', '/notifications'));
    expect(screen.getByRole('button', { name: '알림 3개' })).toBeInTheDocument();
  });

  it('로그인 전에는 이름 줄과 알림 종 없이 홈으로·로그아웃만 둔다', () => {
    renderSidebar();
    expect(screen.queryByRole('link', { name: /마이페이지/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /^알림/ })).toBeNull();
    expect(screen.getByRole('link', { name: '홈으로' })).toBeInTheDocument();
  });

  it('접힌 상태에서 부모를 누르면 사이드바가 펼쳐지며 자식 메뉴에 도달할 수 있다', async () => {
    const user = userEvent.setup();
    renderSidebar();

    await user.click(screen.getByRole('button', { name: '사이드바 접기' }));
    // 접힌 폭에는 하위 메뉴를 놓을 자리가 없어 자식이 렌더되지 않는다.
    expect(screen.queryByRole('link', { name: /홍보 요청/ })).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /홍보 관리/ }));

    // 눌러도 아무 일이 없으면 이 두 메뉴는 사이드바로 영영 도달할 수 없다.
    expect(screen.getByRole('button', { name: '사이드바 접기' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /홍보 요청/ })).toHaveAttribute(
      'href',
      '/admin/promotion-requests',
    );
  });

  it('접힌 뱃지 항목의 접근성 이름이 메뉴명을 중복해 읽지 않는다', async () => {
    const user = userEvent.setup();
    renderSidebar();

    await waitFor(() =>
      expect(screen.getByRole('link', { name: /동아리 관리/ })).toHaveTextContent('4'),
    );
    await user.click(screen.getByRole('button', { name: '사이드바 접기' }));

    const clubsLink = screen.getByRole('link', { name: /동아리 관리/ });
    expect(clubsLink).toHaveAccessibleName('동아리 관리 4건 처리 대기');
  });

  it('미처리 건수 조회가 실패해도 메뉴는 모두 렌더된다', async () => {
    server.use(
      http.get('*/admin/pending-counts', () =>
        HttpResponse.json({ ok: false, data: null, message: '오류' }, { status: 500 }),
      ),
    );
    renderSidebar();

    expect(screen.getByRole('link', { name: /동아리 관리/ })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /신고 관리/ })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('link', { name: /1:1 문의/ })).not.toHaveTextContent('7'),
    );
  });

  it('대시보드 바로 아래에 주간 브리핑이 뱃지 없는 단독 메뉴로 있고, ADMIN_SECTIONS 에는 없다', async () => {
    renderSidebar();

    const navLinks = within(screen.getByRole('navigation', { name: '관리 영역' })).getAllByRole('link');
    expect(navLinks[0]).toHaveAccessibleName('대시보드');
    expect(navLinks[1]).toHaveAccessibleName('주간 브리핑');
    expect(navLinks[1]).toHaveAttribute('href', '/admin/weekly-briefing');
    expect(ADMIN_SECTIONS.some((section) => section.href === '/admin/weekly-briefing')).toBe(false);
  });

  it('주간 브리핑 경로(하위 포함)에서는 주간 브리핑만 활성이고 대시보드는 활성이 아니다', async () => {
    for (const pathname of ['/admin/weekly-briefing', '/admin/weekly-briefing/print']) {
      mockUsePathname.mockReturnValue(pathname);
      const { unmount } = renderSidebar();
      expect(screen.getByRole('link', { name: '주간 브리핑' })).toHaveAttribute('aria-current', 'page');
      expect(screen.getByRole('link', { name: '대시보드' })).not.toHaveAttribute('aria-current');
      unmount();
    }
  });

  // 보던 화면의 단독 메뉴를 다시 누를 때만 replace 다 — 방문 기록을 쌓을지는 Next 안에서 정해져 jsdom 으로는 볼 수 없어 배선만 고정한다.
  // usePathname 은 쿼리를 싣지 않으므로 첫 행이 `?week=<지난주>` 를 보던 중의 재클릭도 대표한다.
  it.each<[string, string | RegExp, 'true' | 'false']>([
    ['/admin/weekly-briefing', '주간 브리핑', 'true'],
    ['/admin', '주간 브리핑', 'false'],
    ['/admin/weekly-briefing/print', '주간 브리핑', 'false'],
    ['/admin', '대시보드', 'true'],
    ['/admin/clubs', /동아리 관리/, 'false'],
  ])('%s 에서 %s 메뉴의 replace 는 %s 다 — 정확히 그 주소의 단독 메뉴만', (pathname, linkName, expectedReplace) => {
    mockUsePathname.mockReturnValue(pathname);
    renderSidebar();

    expect(screen.getByRole('link', { name: linkName })).toHaveAttribute('data-replace', expectedReplace);
  });
});
