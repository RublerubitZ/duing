import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, onTestFinished, vi, beforeEach } from 'vitest';

import { ApiError, NETWORK_ERROR_MESSAGE } from '@duing/api';
import { useAuthStore, type AuthStatus } from '@duing/stores';
import type { UserRole } from '@duing/types';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { SESSION_USER_KEY } from '@/app/_lib/authBoot';
import { useUnsavedChangesGuard } from '@/app/_lib/useUnsavedChangesGuard';

// 로그아웃 실패 문구 — 리터럴로 적는다(상수를 import 하면 문구가 바뀌어도 통과한다).
const SWITCHED_TEXT = '다른 탭에서 로그인 상태가 바뀌었어요. 이 화면에서는 저장되지 않아요.';
const ENDED_TEXT = '로그아웃되었어요. 이 화면에서는 저장되지 않아요.';
const LOGOUT_BLOCKED_TEXT =
  '로그아웃하지 못했어요. 다른 탭에서 로그인 상태가 바뀌었어요 — 새로고침한 뒤 다시 로그아웃해주세요.';
const OFFLINE_LOGOUT_TEXT =
  '로그아웃하지 못했습니다. 네트워크 연결 후 다시 시도하고 이 기기를 떠나지 마세요.';
const mockLogout = vi.fn().mockResolvedValue(undefined);
const mockRefresh = vi.fn();
const mockMeData = vi.fn<() => { id?: number; name: string; role?: UserRole } | undefined>(() => ({
  name: '홍길동',
}));
const mockMyClubs = vi.fn<
  () =>
    | Array<{
        clubId: number;
        clubName: string;
        myRole: 'LEADER' | 'OFFICER' | 'MEMBER';
        status: 'ACTIVE' | 'PENDING_APPROVAL';
      }>
    | undefined
>(() => []);

vi.mock('next/link', () => ({
  default: ({
    href,
    children,
    ...rest
  }: {
    href: string;
    children: React.ReactNode;
    [key: string]: unknown;
  }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
// 스토어는 모킹하지 않는다 — 메뉴는 useSeededAuthStatus(useSyncExternalStore)로 상태를 읽으므로
// 셀렉터 한 번 호출로 대체되는 가짜 스토어로는 구독 계약이 재현되지 않는다.
vi.mock('@duing/hooks', () => ({
  useMeQuery: () => ({ data: mockMeData() }),
  useMyClubsQuery: () => ({ data: mockMyClubs() }),
  useLogout: () => mockLogout,
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: mockRefresh }),
}));

import { UserMenu } from '../../components/UserMenu';

// 저장하지 않은 입력이 있는 화면을 흉내 낸다.
function DirtyForm() {
  return useUnsavedChangesGuard(true).leaveDialog;
}

function setStatus(status: AuthStatus) {
  act(() => useAuthStore.setState({ status }));
}

describe('UserMenu', () => {
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllEnvs();
    window.localStorage.removeItem('duing.kakao.used');
  });

  beforeEach(() => {
    useAuthStore.setState(useAuthStore.getInitialState(), true);
    mockLogout.mockReset().mockResolvedValue(undefined);
    window.localStorage.removeItem(SESSION_USER_KEY);
    mockRefresh.mockClear();
    mockMeData.mockReturnValue({ id: 1, name: '홍길동' });
    mockMyClubs.mockReturnValue([]);
  });

  function renderMenu() {
    return render(
      <ToastProvider>
        <UserMenu />
      </ToastProvider>,
    );
  }

  it('미인증 상태면 아무것도 렌더링하지 않는다', () => {
    setStatus('unauthenticated');
    const { container } = renderMenu();
    expect(container.firstChild).toBeNull();
  });

  it('인증 상태면 트리거에 사용자 이름이 표시된다', () => {
    setStatus('authenticated');
    renderMenu();
    expect(screen.getByRole('button', { name: /홍길동님/ })).toBeInTheDocument();
  });

  // 시드 구간의 계약 — 서버 힌트·로컬 이력으로 authenticated 를 세운 직후에는 프로필이 아직 없다.
  // 그때 메뉴를 감추면 로그인한 사용자가 첫 화면에서 자기 진입점을 잃는다.
  it('인증 상태에서 프로필이 아직 안 왔으면 회원 폴백으로 트리거를 렌더한다', () => {
    setStatus('authenticated');
    mockMeData.mockReturnValue(undefined);
    renderMenu();
    expect(screen.getByRole('button', { name: /회원님/ })).toBeInTheDocument();
  });

  it('메뉴를 열면 항목이 menuitem 으로 노출되고 로그아웃 시 logout + router.refresh 가 호출된다', async () => {
    setStatus('authenticated');
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));

    expect(screen.getByRole('menuitem', { name: '마이페이지' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: '설정' })).toBeInTheDocument();

    await user.click(screen.getByRole('menuitem', { name: '로그아웃' }));

    await waitFor(() => {
      expect(mockLogout).toHaveBeenCalledTimes(1);
      expect(mockRefresh).toHaveBeenCalledTimes(1);
    });
  });

  // 이 메뉴의 로그아웃은 문서를 새로 열지 않는다 — 다음 문서로 넘기지 않고 바로 알린다.
  it.each([
    ['카카오를 썼으면 카카오에서도 로그아웃하라고 알린다', '1', 1],
    ['학번으로만 썼으면 알리지 않는다', null, 0],
  ])('로그아웃하면 — %s', async (_label, kakaoUsed, noticeCount) => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
    if (kakaoUsed !== null) window.localStorage.setItem('duing.kakao.used', kakaoUsed);
    setStatus('authenticated');
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    await user.click(screen.getByRole('menuitem', { name: '로그아웃' }));

    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
    expect(screen.queryAllByText(/카카오 계정에서도 로그아웃해 주세요/)).toHaveLength(noticeCount);
    expect(window.localStorage.getItem('duing.kakao.used')).toBeNull();
    expect(window.sessionStorage).toHaveLength(0);
  });

  it.each([
    ['성공하면 운영진의 마지막 동아리·모집 임시저장을 지운다', true],
    ['실패하면 남겨 이어 쓸 수 있게 한다', false],
  ])('로그아웃에 %s', async (_label, succeeds) => {
    const operatorKeys = ['duing:manage:last-club', 'duing:recruitment-draft:7:1'];
    for (const operatorKey of operatorKeys) window.localStorage.setItem(operatorKey, '1');
    if (!succeeds) mockLogout.mockRejectedValueOnce(new Error('network'));
    setStatus('authenticated');
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    await user.click(screen.getByRole('menuitem', { name: '로그아웃' }));

    if (succeeds) await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
    else await screen.findByText(OFFLINE_LOGOUT_TEXT);
    const remaining = operatorKeys.filter((operatorKey) => window.localStorage.getItem(operatorKey) !== null);
    expect(remaining).toEqual(succeeds ? [] : operatorKeys);
    for (const operatorKey of operatorKeys) window.localStorage.removeItem(operatorKey);
  });

  it('다른 화면에서 임시저장한 모집 글이 있으면 지우기 전에 묻고, 취소하면 로그인과 글을 그대로 둔다', async () => {
    const draftKey = 'duing:recruitment-draft:1:7';
    window.localStorage.setItem(draftKey, '1');
    setStatus('authenticated');
    const user = userEvent.setup();
    renderMenu();
    const pressLogout = async () => {
      await user.click(screen.getByRole('button', { name: /홍길동님/ }));
      await user.click(screen.getByRole('menuitem', { name: '로그아웃' }));
      return screen.findByRole('dialog', { name: '작성 중이던 모집 글이 있어요' });
    };

    expect(await pressLogout()).toHaveTextContent('지금 로그아웃하면 새 모집 작성에 임시저장한 내용이 지워져요.');
    await user.click(screen.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.getByRole('button', { name: /홍길동님/ })).toHaveFocus());
    expect(mockLogout).not.toHaveBeenCalled();
    expect(window.localStorage.getItem(draftKey)).toBe('1');

    await pressLogout();
    expect(mockLogout).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
    expect(window.localStorage.getItem(draftKey)).toBeNull();
  });

  it('작성 중인 글이 있으면 로그아웃을 요청하기 전에 묻고, 계속 쓰기를 고르면 로그아웃하지 않는다', async () => {
    setStatus('authenticated');
    const user = userEvent.setup();
    render(<DirtyForm />);
    renderMenu();
    const pressLogout = async () => {
      await user.click(screen.getByRole('button', { name: /홍길동님/ }));
      await user.click(screen.getByRole('menuitem', { name: '로그아웃' }));
      await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    };

    await pressLogout();
    await user.click(screen.getByRole('button', { name: '계속 쓰기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mockLogout).not.toHaveBeenCalled();

    await pressLogout();
    expect(mockLogout).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    await waitFor(() => expect(mockLogout).toHaveBeenCalledTimes(1));
  });

  it.each([
    ['계속 쓰기를 고르면', '계속 쓰기', 0],
    ['로그아웃을 골랐는데 실패하면', '로그아웃', 1],
  ])('로그아웃을 묻는 창에서 %s 포커스가 메뉴 버튼으로 돌아온다 — 누른 메뉴 항목은 이미 사라졌다', async (_label, answer, logoutCalls) => {
    mockLogout.mockRejectedValue(new Error('network'));
    // jsdom 에는 애니메이션이 없다 — 메뉴의 animationName 을 열림·닫힘마다 다르게 돌려 Radix Presence 가 animationend 까지 메뉴를 남기게 한다.
    const realGetComputedStyle = window.getComputedStyle.bind(window);
    const computedStyleSpy = vi.spyOn(window, 'getComputedStyle').mockImplementation((element, pseudoElement) => {
      const styles = realGetComputedStyle(element, pseudoElement);
      if (element.getAttribute('role') !== 'menu') return styles;
      return new Proxy(styles, {
        get(target, property) {
          if (property === 'animationName') return element.getAttribute('data-state') === 'closed' ? 'exit' : 'enter';
          const value: unknown = Reflect.get(target, property);
          return typeof value === 'function' ? value.bind(target) : value;
        },
      });
    });
    onTestFinished(() => computedStyleSpy.mockRestore());
    setStatus('authenticated');
    const user = userEvent.setup();
    render(<DirtyForm />);
    renderMenu();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    const menu = screen.getByRole('menu');
    await user.click(screen.getByRole('menuitem', { name: '로그아웃' }));
    await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    // jsdom 에는 AnimationEvent 가 없어 이름을 직접 단다.
    const exitAnimationEnd = new Event('animationend');
    Object.defineProperty(exitAnimationEnd, 'animationName', { value: 'exit' });
    act(() => {
      menu.dispatchEvent(exitAnimationEnd);
    });
    expect(menu).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: answer }));
    await waitFor(() => expect(screen.getByRole('button', { name: /홍길동님/ })).toHaveFocus());
    expect(mockLogout).toHaveBeenCalledTimes(logoutCalls);
  });

  // 다른 탭 때문에 막혔으면 누를 때의 표지로 고른 문구(비면 로그아웃됨, 사용자가 있으면 못 함), 진짜 오프라인이면 지금 문구 그대로.
  // 표지는 로그아웃을 누를 때의 공유 표지 — 막혔으면 그 값으로 다시 판정한다(사용자가 있으면 로그아웃되지 않았다).
  it.each<[string, string, string | null, string]>([
    ['다른 탭의 계정 전환으로 막힘(표지에 다른 사용자)', SWITCHED_TEXT, '2', LOGOUT_BLOCKED_TEXT],
    ['다른 탭의 로그아웃·만료로 막힘(표지 없음)', ENDED_TEXT, null, ENDED_TEXT],
    ['로그아웃으로 막힌 뒤 다른 탭이 다시 로그인(표지에 사용자)', ENDED_TEXT, '3', LOGOUT_BLOCKED_TEXT],
    ['진짜 오프라인(표지 그대로)', NETWORK_ERROR_MESSAGE, '1', OFFLINE_LOGOUT_TEXT],
  ])('로그아웃 실패 문구 — %s', async (_label, rejectedMessage, sharedSessionUser, expectedToast) => {
    vi.stubEnv('NEXT_PUBLIC_KAKAO_REST_API_KEY', 'test-rest-api-key');
    window.localStorage.setItem('duing.kakao.used', '1');
    setStatus('authenticated');
    if (sharedSessionUser !== null) window.localStorage.setItem(SESSION_USER_KEY, sharedSessionUser);
    mockLogout.mockRejectedValueOnce(new ApiError(0, rejectedMessage, undefined, 'NETWORK'));
    // 기본 시간(5초)을 흘려 토스트가 남는지 본다 — 실제 시간도 흐르게 둬 userEvent·findBy 대기는 그대로 돈다.
    vi.useFakeTimers({ shouldAdvanceTime: true });
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    renderMenu();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    await user.click(screen.getByRole('menuitem', { name: '로그아웃' }));

    expect(await screen.findByText(expectedToast)).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();
    // 로그아웃하지 못했으면 카카오 안내도 아직이다 — 표시를 남겨 성공할 때 알린다.
    expect(screen.queryByText(/카카오 계정에서도 로그아웃해 주세요/)).not.toBeInTheDocument();
    expect(window.localStorage.getItem('duing.kakao.used')).toBe('1');
    // 막혔으면 '로그아웃하지 못했습니다' 는 뜨지 않는다(오프라인 행은 그 문구 하나).
    expect(screen.queryAllByText(/로그아웃하지 못했습니다/)).toHaveLength(
      expectedToast === OFFLINE_LOGOUT_TEXT ? 1 : 0,
    );
    // 막혔으면 닫을 때까지 남고(공용 기기에서 '못 했다' 가 사라지지 않게), 막히지 않은 실패는 기본 시간 뒤 닫힌다.
    act(() => vi.advanceTimersByTime(6_000));
    expect(screen.queryAllByText(expectedToast)).toHaveLength(expectedToast === OFFLINE_LOGOUT_TEXT ? 0 : 1);
  });

  it('로그아웃 실패 시 오류를 알리고 세션 화면을 유지해 다시 시도할 수 있다', async () => {
    setStatus('authenticated');
    mockLogout.mockRejectedValueOnce(new Error('network')).mockResolvedValueOnce(undefined);
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    await user.click(screen.getByRole('menuitem', { name: '로그아웃' }));

    expect(await screen.findByText(/로그아웃하지 못했습니다/)).toBeInTheDocument();
    expect(mockRefresh).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    await user.click(screen.getByRole('menuitem', { name: '로그아웃' }));
    await waitFor(() => expect(mockRefresh).toHaveBeenCalledTimes(1));
    expect(mockLogout).toHaveBeenCalledTimes(2);
  });

  it('ADMIN 이면 총동연 콘솔 항목이 노출되고 대시보드(/admin)로 연결된다', async () => {
    setStatus('authenticated');
    mockMeData.mockReturnValue({ name: '홍길동', role: 'ADMIN' });
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));

    const consoleItem = screen.getByRole('menuitem', { name: '총동연 콘솔' });
    expect(consoleItem).toBeInTheDocument();
    expect(consoleItem).toHaveAttribute('href', '/admin');
  });

  it('비ADMIN 이면 총동연 콘솔 항목이 노출되지 않는다', async () => {
    setStatus('authenticated');
    mockMeData.mockReturnValue({ name: '홍길동', role: 'STUDENT' });
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));

    expect(screen.getByRole('menuitem', { name: '마이페이지' })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: '총동연 콘솔' })).not.toBeInTheDocument();
  });

  it('관리 동아리가 1개면 "운영진 콘솔 · 동아리명" 이 그 동아리 콘솔로 연결된다', async () => {
    setStatus('authenticated');
    mockMyClubs.mockReturnValue([{ clubId: 7, clubName: '고정관념', myRole: 'LEADER', status: 'ACTIVE' }]);
    const user = userEvent.setup();
    renderMenu();
    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    expect(screen.getByRole('menuitem', { name: '운영진 콘솔 · 고정관념' })).toHaveAttribute('href', '/manage?clubId=7');
  });

  it('관리 동아리가 2개 이상이면 "운영진 콘솔" 이 /manage 로 연결된다', async () => {
    setStatus('authenticated');
    mockMyClubs.mockReturnValue([
      { clubId: 7, clubName: '고정관념', myRole: 'LEADER', status: 'ACTIVE' },
      { clubId: 8, clubName: '동6', myRole: 'OFFICER', status: 'ACTIVE' },
    ]);
    const user = userEvent.setup();
    renderMenu();
    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    expect(screen.getByRole('menuitem', { name: '운영진 콘솔' })).toHaveAttribute('href', '/manage');
  });

  it('부원뿐이거나 비활성 동아리만 관리하면 운영진 콘솔 항목이 없다', async () => {
    setStatus('authenticated');
    mockMyClubs.mockReturnValue([
      { clubId: 7, clubName: '고정관념', myRole: 'MEMBER', status: 'ACTIVE' },
      { clubId: 9, clubName: '대기', myRole: 'LEADER', status: 'PENDING_APPROVAL' },
    ]);
    const user = userEvent.setup();
    renderMenu();
    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    expect(screen.queryByRole('menuitem', { name: /운영진 콘솔/ })).not.toBeInTheDocument();
  });

  it('Esc 키로 열린 메뉴가 닫힌다', async () => {
    setStatus('authenticated');
    const user = userEvent.setup();
    renderMenu();

    await user.click(screen.getByRole('button', { name: /홍길동님/ }));
    expect(screen.getByRole('menu')).toBeInTheDocument();

    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
  });
});
