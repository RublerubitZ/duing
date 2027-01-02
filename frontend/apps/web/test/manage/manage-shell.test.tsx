import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi, beforeAll, afterAll } from 'vitest';
import { ApiError, NETWORK_ERROR_MESSAGE } from '@duing/api';
import type { ManagedClub, User } from '@duing/types';

// 로그아웃 실패 문구 — 리터럴로 적는다(상수를 import 하면 문구가 바뀌어도 통과한다).
const SWITCHED_TEXT = '다른 탭에서 로그인 상태가 바뀌었어요. 이 화면에서는 저장되지 않아요.';
const ENDED_TEXT = '로그아웃되었어요. 이 화면에서는 저장되지 않아요.';
const LOGOUT_BLOCKED_TEXT =
  '로그아웃하지 못했어요. 다른 탭에서 로그인 상태가 바뀌었어요 — 새로고침한 뒤 다시 로그아웃해주세요.';
const OFFLINE_LOGOUT_TEXT = '로그아웃하지 못했습니다. 네트워크 연결 후 다시 시도해 주세요.';
const pushSpy = vi.fn();
const replaceSpy = vi.fn();
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: pushSpy, replace: replaceSpy }),
}));

// 경로 변경을 테스트에서 흉내 내려고 가변 값으로 둔다(vi.mock 은 호이스팅되므로 vi.hoisted).
const nav = vi.hoisted(() => ({ pathname: '/manage/clubs/1' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/components/duing/BrandMark', () => ({
  BrandMark: () => <span>Duing</span>,
}));

const addToast = vi.fn();
vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast }),
}));

const CLUBS: ManagedClub[] = [
  { clubId: 1, clubName: 'AI 동아리', logoUrl: null, myRole: 'LEADER', centralClub: true, activeRecruitmentCount: 2 },
];

const ME: User = {
  id: 7,
  studentId: '20240001',
  name: '김도윤',
  phone: '01000000000',
  grade: 'JUNIOR',
  role: 'STUDENT',
};

// 알림 패널은 데스크탑 벨을 눌러야 열린다 — 셸 테스트는 벨의 자리만 본다.
vi.mock('@/app/_components/NotificationSheet', () => ({ NotificationSheet: () => null }));

const logoutSpy = vi.fn(async () => {});
vi.mock('@duing/hooks', () => ({
  useManagedClubsQuery: () => ({ data: CLUBS, isLoading: false }),
  useMeQuery: () => ({ data: ME }),
  useLogout: () => logoutSpy,
  // 사이드바가 선택된 모집의 지원 방식을 보고 지원자·통계를 감춘다 — 이 화면은 모집 컨텍스트가 없다.
  useRecruitmentDetailQuery: () => ({ data: undefined }),
  // ManageNav 의 통계 폴백(진행 중 모집 판정)이 쓴다 — 셸 테스트는 나브 판정을 다루지 않으므로 빈 값.
  useClubRecruitmentsQuery: () => ({ data: undefined }),
  // ManageNav 의 시설 예약 메뉴 판정(비중앙일 때만 예약 기록 조회) — 셸 테스트의 동아리는 중앙동아리라 조회하지 않는다.
  useClubFacilityBookingsQuery: () => ({ data: undefined }),
  useUnreadCountQuery: () => ({ data: { count: 2 } }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { useAuthStore } from '@duing/stores';

import { SESSION_USER_KEY, setConfirmedSessionUser } from '@/app/_lib/authBoot';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';
import { ManageShell } from '@/app/manage/_components/ManageShell';

// 로그아웃 후 이동은 window.location.replace(하드 이동)다 — jsdom 은 Location 을 재정의할 수 없어 전역을 스텁한다.
const hardReplaceSpy = vi.fn();
beforeAll(() => vi.stubGlobal('location', { ...window.location, replace: hardReplaceSpy }));
afterAll(() => vi.unstubAllGlobals());

// 저장하지 않은 입력이 있는 화면을 흉내 낸다.
function DirtyForm() {
  return useUnsavedChangesGuard(true).leaveDialog;
}

describe('ManageShell — 접기·푸터', () => {
  beforeEach(() => {
    window.localStorage.clear();
    nav.pathname = '/manage/clubs/1';
    pushSpy.mockReset();
    replaceSpy.mockReset();
    hardReplaceSpy.mockClear();
    logoutSpy.mockClear();
    addToast.mockClear();
  });

  it('접기 토글 시 localStorage 에 저장되고, 재마운트(새로고침) 후에도 접힘이 유지된다', async () => {
    const user = userEvent.setup();
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    await user.click(screen.getByRole('button', { name: '사이드바 접기' }));
    expect(window.localStorage.getItem('duing:manage:sidebar-collapsed')).toBe('1');

    cleanup();
    render(<ManageShell currentClubId={1}>본문</ManageShell>);
    expect(await screen.findByRole('button', { name: '사이드바 펼치기' })).toBeInTheDocument();
  });

  it('접힘 상태에서 내비 링크의 title 툴팁·접근 가능한 이름이 유지되고, 클럽 전환 헤더는 숨는다', async () => {
    window.localStorage.setItem('duing:manage:sidebar-collapsed', '1');
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    const dashboardLink = await screen.findByRole('link', { name: '대시보드' });
    expect(dashboardLink).toHaveAttribute('title', '대시보드');
    expect(screen.queryByRole('button', { name: /동아리 전환/ })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '로그아웃' })).toBeInTheDocument();
  });

  it('펼침 상태에서 클럽 전환 트리거·내 이름·로그아웃이 표시된다', () => {
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    expect(screen.getByRole('button', { name: /동아리 전환/ })).toBeInTheDocument();
    expect(screen.getByText('김도윤')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '로그아웃' })).toBeInTheDocument();
  });

  it('사이드바 푸터 도움말은 새 창으로 여는 FAQ 링크다', async () => {
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    // 콘솔 밖 페이지라 같은 탭으로 보내면 돌아올 길이 없다 — 새 창으로 열고 그 사실을 이름에도 남긴다.
    const help = await screen.findByRole('link', { name: '도움말 (새 창)' });
    expect(help).toHaveAttribute('href', '/faq');
    expect(help).toHaveAttribute('target', '_blank');
    expect(help).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it('로그아웃 클릭 시 logout 후 홈으로 replace 한다', async () => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
    window.localStorage.setItem('duing.kakao.used', '1');
    const user = userEvent.setup();
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    await user.click(screen.getByRole('button', { name: '로그아웃' }));

    expect(logoutSpy).toHaveBeenCalledTimes(1);
    expect(hardReplaceSpy).toHaveBeenCalledWith('/');
    // 문서를 새로 열므로 카카오 안내는 다음 문서로 넘긴다.
    expect(window.sessionStorage.getItem('duing.kakao.logout-notice')).toBe('1');
    window.sessionStorage.clear();
    vi.unstubAllEnvs();
  });

  it('작성 중인 글이 있으면 로그아웃을 요청하기 전에 묻고, 계속 쓰기를 고르면 로그아웃하지 않는다', async () => {
    const user = userEvent.setup();
    render(<ManageShell currentClubId={1}><DirtyForm /></ManageShell>);

    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    await user.click(await screen.findByRole('button', { name: '계속 쓰기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(logoutSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    const dialog = await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    expect(logoutSpy).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/'));
    expect(logoutSpy).toHaveBeenCalledTimes(1);
    // 이미 물었으니 문서를 떠날 때 브라우저가 다시 묻지 않는다.
    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(false);
  });

  it('임시저장한 모집 글이 있으면 로그아웃하기 전에 묻는다', async () => {
    window.localStorage.setItem('duing:recruitment-draft:7:1', '1');
    const user = userEvent.setup();
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    const dialog = await screen.findByRole('dialog', { name: '작성 중이던 모집 글이 있어요' });
    expect(logoutSpy).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(hardReplaceSpy).toHaveBeenCalledWith('/'));
    expect(window.localStorage.getItem('duing:recruitment-draft:7:1')).toBeNull();
  });

  // 다른 탭 때문에 막혔으면 누를 때의 표지로 고른 문구(비면 로그아웃됨, 사용자가 있으면 못 함), 진짜 오프라인이면 지금 문구 그대로.
  // 표지는 로그아웃을 누를 때의 공유 표지 — 막혔으면 그 값으로 다시 판정한다(사용자가 있으면 로그아웃되지 않았다).
  it.each<[string, string, string | null, string]>([
    ['다른 탭의 계정 전환으로 막힘(표지에 다른 사용자)', SWITCHED_TEXT, '2', LOGOUT_BLOCKED_TEXT],
    ['다른 탭의 로그아웃·만료로 막힘(표지 없음)', ENDED_TEXT, null, ENDED_TEXT],
    ['로그아웃으로 막힌 뒤 다른 탭이 다시 로그인(표지에 사용자)', ENDED_TEXT, '3', LOGOUT_BLOCKED_TEXT],
    ['진짜 오프라인(표지 그대로)', NETWORK_ERROR_MESSAGE, '1', OFFLINE_LOGOUT_TEXT],
  ])('로그아웃 실패 문구 — %s', async (_label, rejectedMessage, sharedSessionUser, expectedToast) => {
    if (sharedSessionUser !== null) window.localStorage.setItem(SESSION_USER_KEY, sharedSessionUser);
    logoutSpy.mockRejectedValueOnce(new ApiError(0, rejectedMessage, undefined, 'NETWORK'));
    const user = userEvent.setup();
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    await user.click(screen.getByRole('button', { name: '로그아웃' }));

    // 막혔으면 닫을 때까지 남긴다(공용 기기에서 '못 했다' 가 5초 뒤 사라지지 않게) — 오프라인은 지금처럼 자동으로 닫힌다.
    const expectedOptions =
      expectedToast === OFFLINE_LOGOUT_TEXT ? { variant: 'error' } : { variant: 'error', durationMs: 0 };
    await waitFor(() => expect(addToast).toHaveBeenCalledWith(expectedToast, expectedOptions));
    // 토스트는 그 문구 하나뿐이다 — 막혔으면 '로그아웃하지 못했습니다' 를 따로 띄우지 않는다.
    expect(addToast).toHaveBeenCalledTimes(1);
    expect(hardReplaceSpy).not.toHaveBeenCalled();
  });

  // 드로어 안 링크를 미저장 이탈 가드가 capture 에서 멈추면 래퍼 onClick 이 실행되지 않아 드로어가
  // 열린 채 남는다 — 확인 후 이동한 새 화면을 드로어가 덮지 않도록 경로 변경으로도 닫혀야 한다.
  it('경로가 바뀌면 모바일 드로어가 닫힌다', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<ManageShell currentClubId={1}>본문</ManageShell>);

    await user.click(screen.getByRole('button', { name: '메뉴 열기' }));
    expect(await screen.findByRole('dialog', { name: '운영진 콘솔 메뉴' })).toBeInTheDocument();

    nav.pathname = '/manage/clubs/1/info';
    rerender(<ManageShell currentClubId={1}>본문</ManageShell>);

    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '운영진 콘솔 메뉴' })).not.toBeInTheDocument(),
    );
  });

  it('알림은 데스크탑 사이드바와 모바일 헤더에 있고, 드로어에는 겹쳐 두지 않는다', async () => {
    useAuthStore.setState({ status: 'authenticated', isVerified: true, user: null });
    const user = userEvent.setup();
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    const sidebar = screen.getByRole('complementary', { name: '운영진 콘솔 사이드바' });
    expect(within(sidebar).getByRole('button', { name: '알림 2개' })).toBeInTheDocument();
    const menuButton = screen.getByRole('button', { name: '메뉴 열기' });
    expect(within(screen.getByRole('main')).getByRole('link', { name: '알림 2개' })).toHaveAttribute('href', '/notifications');

    await user.click(menuButton);
    const drawer = within(await screen.findByRole('dialog', { name: '운영진 콘솔 메뉴' }));
    expect(drawer.queryByRole('button', { name: /알림/ })).not.toBeInTheDocument();
    useAuthStore.setState(useAuthStore.getInitialState(), true);
  });

  it('드로어에서 메뉴 아이콘을 정확히 눌러도 드로어가 닫힌다', async () => {
    const user = userEvent.setup();
    render(<ManageShell currentClubId={1}>본문</ManageShell>);
    await user.click(screen.getByRole('button', { name: '메뉴 열기' }));
    const drawer = within(await screen.findByRole('dialog', { name: '운영진 콘솔 메뉴' }));
    const icon = drawer.getByRole('link', { name: '활동 피드' }).querySelector('svg');
    if (!icon) throw new Error('메뉴 아이콘이 없다');
    await user.click(icon);
    await waitFor(() =>
      expect(screen.queryByRole('dialog', { name: '운영진 콘솔 메뉴' })).not.toBeInTheDocument(),
    );
  });

  // ManageGuard 자체 단위 테스트와 별개로, ManageShell 이 currentClubId 를 가드에 실제로 넘기는지
  // 확인한다 — 이 배선이 빠지면 URL 의 clubId 만 바꿔 남의 콘솔이 열리는 회귀가 그대로 돌아온다.
  it('운영 권한이 없는 clubId 로 들어오면 본문·사이드바 대신 403 안내만 렌더한다', () => {
    render(<ManageShell currentClubId={25}>본문</ManageShell>);

    expect(screen.queryByText('본문')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '대시보드' })).not.toBeInTheDocument();
    expect(
      screen.getByRole('heading', { name: '이 동아리의 운영 권한이 없습니다.' }),
    ).toBeInTheDocument();
  });
});

describe('ManageShell — 뒤로가기로 되살아난 문서(bfcache)', () => {
  const transition = (type: 'pagehide' | 'pageshow', persisted = true) =>
    window.dispatchEvent(Object.assign(new Event(type), { persisted }));
  const visibilityTo = (state: DocumentVisibilityState) => {
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue(state);
    document.dispatchEvent(new Event('visibilitychange'));
  };

  beforeEach(() => {
    window.localStorage.setItem(SESSION_USER_KEY, '7');
    setConfirmedSessionUser('7');
  });
  afterEach(() => {
    window.localStorage.clear();
    setConfirmedSessionUser(undefined);
    document.body.style.visibility = '';
    vi.restoreAllMocks();
  });

  it('떠난 사이 로그아웃했으면 새로고침될 때까지 이전 사용자의 화면을 가려 둔다', () => {
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    transition('pagehide');
    expect(screen.getByText('본문')).not.toBeVisible();
    window.localStorage.removeItem(SESSION_USER_KEY);
    transition('pageshow');

    expect(screen.getByText('본문')).not.toBeVisible();
  });

  it('로그인 상태가 그대로면 바로 다시 보인다', () => {
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    transition('pagehide');
    transition('pageshow');

    expect(screen.getByText('본문')).toBeVisible();
  });

  it('pageshow 없이 살아난 문서도 다시 보이는 순간 되돌린다 — 보관되기 직전(hidden)에는 가린 채로 둔다', () => {
    render(<ManageShell currentClubId={1}>본문</ManageShell>);

    transition('pagehide');
    visibilityTo('hidden');
    expect(screen.getByText('본문')).not.toBeVisible();

    visibilityTo('visible');
    expect(screen.getByText('본문')).toBeVisible();
  });
});
