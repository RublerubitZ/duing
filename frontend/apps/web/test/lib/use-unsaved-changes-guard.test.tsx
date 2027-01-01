import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';

const push = vi.fn();
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

import { OfflineNavigationGuard } from '@/app/_components/OfflineNavigationGuard';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import {
  clearNavigationPending,
  hasPendingSelfTraversal,
  isNavigationPending,
  markNavigationPending,
} from '@/app/_lib/backDismiss';
import { toRoute } from '@/app/_lib/route';
import {
  confirmUnsavedBeforeLogout,
  requestGuardedNavigation,
  skipNextUnloadWarning,
  useUnsavedChangesGuard,
} from '@/app/_lib/useUnsavedChangesGuard';

function Probe({ dirty, guardBack = false, logoutOnly = false }: { dirty: boolean; guardBack?: boolean; logoutOnly?: boolean }) {
  const { leaveDialog } = useUnsavedChangesGuard(dirty, { guardBack, logoutOnly });
  return (
    <div>
      <a href="/manage/clubs/1">대시보드</a>
      {/* 활성 탭처럼 지금 주소와 같은 링크. jsdom 은 실제 내비게이션을 구현하지 않아 기본 동작만 끈다
          (capture 단계의 가드 판정은 이 핸들러보다 먼저 끝나므로 판정에 영향이 없다). */}
      <a
        href={`${window.location.pathname}${window.location.search}`}
        onClick={(event) => event.preventDefault()}
      >
        현재 탭
      </a>
      {leaveDialog}
    </div>
  );
}

describe('useUnsavedChangesGuard', () => {
  beforeEach(() => {
    push.mockReset();
  });

  it('dirty 면 내부 링크 클릭을 가로채 확인 후 이동한다', async () => {
    const user = userEvent.setup();
    render(<Probe dirty />);
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(screen.getByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
    await user.click(screen.getByRole('button', { name: '나가기' }));
    expect(push).toHaveBeenCalledWith('/manage/clubs/1');
  });

  it('dirty 가 아니면 가로채지 않는다', async () => {
    const user = userEvent.setup();
    render(<Probe dirty={false} />);
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('dirty 여도 지금 보고 있는 주소와 같은 링크(활성 탭)는 가로채지 않는다', async () => {
    const user = userEvent.setup();
    render(<Probe dirty />);
    await user.click(screen.getByRole('link', { name: '현재 탭' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it('나가기로 보낸 이동이 로딩 중일 때 누른 다른 링크는 막지 않는다 — 막고 예약을 풀면 다시 연 창의 취소가 그 이동을 버린다', async () => {
    onTestFinished(() => clearNavigationPending());
    // useGuardedRouter 처럼 push 가 이동 예약을 세운다.
    push.mockImplementation(() => markNavigationPending());
    const user = userEvent.setup();
    render(
      <ToastProvider>
        <OfflineNavigationGuard />
        <Probe dirty />
      </ToastProvider>,
    );
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    await user.click(screen.getByRole('button', { name: '나가기' }));
    expect(push).toHaveBeenCalledTimes(1);

    // 이동이 끝나기 전(폼이 아직 더러운 채 마운트) 링크를 또 누른다 — 창을 다시 열지 않고, 예약도 남는다.
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(isNavigationPending()).toBe(true);
  });

  it('오프라인이라 나가기가 이동하지 못했으면 계속 묻는다 — 다시 온라인이 된 뒤 링크를 눌러도 확인 창이 열린다', async () => {
    onTestFinished(() => clearNavigationPending());
    push.mockImplementation(() => markNavigationPending());
    const user = userEvent.setup();
    render(<Probe dirty />);
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    // 창을 연 뒤 연결이 끊겼다 — useGuardedRouter 의 push 는 토스트만 내고 예약을 세우지 않는다(markNavigationPending 도 오프라인이면 무시).
    const onLineSpy = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    await user.click(screen.getByRole('button', { name: '나가기' }));
    onLineSpy.mockRestore();
    expect(isNavigationPending()).toBe(false);

    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(screen.getByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
    expect(requestGuardedNavigation(toRoute('/manage/clubs/2'))).toBe(true);
  });

  it('나가기로 보낸 이동의 예약이 풀리면(커밋·popstate·failsafe) 다시 묻는다 — 이동이 버려져 더러운 폼에 남은 경우', async () => {
    onTestFinished(() => clearNavigationPending());
    push.mockImplementation(() => markNavigationPending());
    const user = userEvent.setup();
    render(<Probe dirty />);
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    await user.click(screen.getByRole('button', { name: '나가기' }));

    // 예약이 살아 있는 동안 시트 항목은 묻지 않는다 — 부른 곳이 그대로 이동해 로딩 중인 이동을 이어받는다.
    expect(requestGuardedNavigation(toRoute('/manage/clubs/2'))).toBe(false);

    // 브라우저 뒤로가기가 로딩 중인 이동을 버리는 등으로 예약이 풀렸다(popstate·커밋·failsafe 모두 이 함수로 푼다).
    act(() => clearNavigationPending());
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(screen.getByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
  });

  it('로그아웃 전 확인 — 저장하지 않은 입력이 없으면 묻지 않고 바로 진행한다', async () => {
    render(<Probe dirty={false} />);
    await expect(confirmUnsavedBeforeLogout()).resolves.toBe(true);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it.each([
    ['로그아웃', true],
    ['계속 쓰기', false],
  ])('로그아웃 전 확인 — 입력이 있으면 창을 열고 [%s]의 답을 돌려준다', async (buttonName, confirmed) => {
    const user = userEvent.setup();
    render(<Probe dirty />);
    const answer = confirmUnsavedBeforeLogout();
    const dialog = await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    expect(dialog).toHaveTextContent('지금 로그아웃하면 입력한 내용이 사라져요.');
    await user.click(screen.getByRole('button', { name: buttonName }));
    await expect(answer).resolves.toBe(confirmed);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it('로그아웃 답은 확인 창의 히스토리 엔트리를 다 거둔 뒤에 온다 — 먼저 오면 뒤늦은 back() 이 홈 이동을 되돌린다', async () => {
    const user = userEvent.setup();
    render(<Probe dirty />);
    const answer = confirmUnsavedBeforeLogout().then(() => ({
      entryLeft: hasOverlayMarker(),
      reclaiming: hasPendingSelfTraversal(),
    }));
    await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    expect(hasOverlayMarker()).toBe(true);
    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    await expect(answer).resolves.toEqual({ entryLeft: false, reclaiming: false });
  });

  it('나가기로 보낸 이동이 로딩 중이면 로그아웃을 다시 묻지 않는다 — 이미 버리기로 한 입력이다', async () => {
    onTestFinished(() => clearNavigationPending());
    push.mockImplementation(() => markNavigationPending());
    const user = userEvent.setup();
    render(<Probe dirty />);
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    await user.click(screen.getByRole('button', { name: '나가기' }));
    await expect(confirmUnsavedBeforeLogout()).resolves.toBe(true);
    // 다른 화면의 임시저장은 버리기로 한 적이 없다 — 그것은 묻는다.
    await expect(confirmUnsavedBeforeLogout((settle) => settle(false))).resolves.toBe(false);
  });

  it.each([
    ['일반 폼', false],
    ['새 모집 작성(logoutOnly) — 다른 동아리의 임시저장일 수 있다', true],
  ])('쓰던 입력과 임시저장이 함께 있으면 창 하나로 둘 다 사라진다고 묻는다 — %s', async (_label, logoutOnly) => {
    const askDraft = vi.fn();
    const user = userEvent.setup();
    render(<Probe dirty logoutOnly={logoutOnly} />);
    const answer = confirmUnsavedBeforeLogout(askDraft);
    expect(await screen.findByRole('dialog')).toHaveTextContent('지금 로그아웃하면 입력한 내용과 임시저장한 모집 글이 사라져요.');
    await user.click(screen.getByRole('button', { name: '로그아웃' }));
    await expect(answer).resolves.toBe(true);
    expect(askDraft).not.toHaveBeenCalled();
  });

  it('logoutOnly 는 새로고침·링크는 그대로 보내고 로그아웃만 묻는다', async () => {
    const user = userEvent.setup();
    render(<Probe dirty logoutOnly />);
    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(false);
    expect(requestGuardedNavigation(toRoute('/manage/clubs/2'))).toBe(false);

    const answer = confirmUnsavedBeforeLogout();
    await user.click(await screen.findByRole('button', { name: '계속 쓰기' }));
    await expect(answer).resolves.toBe(false);
  });

  it('로그아웃을 마치고 떠날 때는 브라우저가 다시 묻지 않는다 — 한 번만 건너뛴다', () => {
    render(<Probe dirty />);
    const dispatchUnload = () => {
      const unloadEvent = new Event('beforeunload', { cancelable: true });
      window.dispatchEvent(unloadEvent);
      return unloadEvent.defaultPrevented;
    };
    skipNextUnloadWarning();
    expect(dispatchUnload()).toBe(false);
    expect(dispatchUnload()).toBe(true);
  });

  it('한 화면에 더러운 가드가 둘이어도 로그아웃을 마치고 떠날 때 다시 묻지 않는다', () => {
    render(
      <>
        <Probe dirty />
        <Probe dirty />
      </>,
    );
    skipNextUnloadWarning();
    const leaving = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(leaving);
    expect(leaving.defaultPrevented).toBe(false);
    const next = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(next);
    expect(next.defaultPrevented).toBe(true);
  });

  it('dirty 면 beforeunload 를 막는다', () => {
    render(<Probe dirty />);
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    expect(event.defaultPrevented).toBe(true);
  });
});

// jsdom 의 traversal 은 태스크 큐에 실린다 — popstate 발화 자체를 기다린다(back-dismiss.test.tsx 와 같은 시험대).
function nextPopState(): Promise<void> {
  return new Promise((resolve) => {
    window.addEventListener('popstate', () => resolve(), { once: true });
  });
}

// 닫기 콜백·죽은 엔트리 건너뛰기·다음 프레임(창 열기·가드 다시 쌓기)까지 흘려보낸다.
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 80));
  });
}

async function pressBack() {
  const popped = nextPopState();
  await act(async () => {
    window.history.back();
    await popped;
  });
  await settle();
}

function isUnloadBlocked(): boolean {
  const unloadEvent = new Event('beforeunload', { cancelable: true });
  window.dispatchEvent(unloadEvent);
  return unloadEvent.defaultPrevented;
}

function hasOverlayMarker(): boolean {
  const state: unknown = window.history.state;
  return typeof state === 'object' && state !== null && '__overlayId' in state;
}

describe('requestGuardedNavigation — 링크가 아닌 이동(알림 시트 항목 등)', () => {
  beforeEach(() => {
    push.mockReset();
    window.history.replaceState(null, '', '/me/club-registration');
  });
  afterEach(async () => {
    cleanup();
    clearNavigationPending();
    await settle();
  });

  it('더러운 가드가 있으면 true 를 돌려주고 이탈 확인 창을 연다 — 나가기를 고르면 가드가 그 주소로 이동한다', async () => {
    const user = userEvent.setup();
    render(<Probe dirty />);

    let intercepted = false;
    act(() => {
      intercepted = requestGuardedNavigation(toRoute('/manage/clubs/1'));
    });

    expect(intercepted).toBe(true);
    expect(push).not.toHaveBeenCalled();
    const dialog = await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    await user.click(screen.getByRole('button', { name: '나가기' }));
    expect(push).toHaveBeenCalledTimes(1);
    expect(push).toHaveBeenCalledWith('/manage/clubs/1');
    expect(dialog).not.toBeInTheDocument();
  });

  it('더러운 가드가 없거나(깨끗함·언마운트) 지금 주소와 같으면 false — 부른 곳이 그대로 이동한다', async () => {
    const { rerender, unmount } = render(<Probe dirty={false} />);
    expect(requestGuardedNavigation(toRoute('/manage/clubs/1'))).toBe(false);

    rerender(<Probe dirty />);
    // 지금 보고 있는 주소(경로+쿼리)는 이탈이 아니다 — 앵커 판별과 같다.
    expect(requestGuardedNavigation(toRoute('/me/club-registration'))).toBe(false);
    window.history.replaceState(null, '', '/me/club-registration?tab=1');
    expect(requestGuardedNavigation(toRoute('/me/club-registration?tab=1'))).toBe(false);

    unmount();
    expect(requestGuardedNavigation(toRoute('/manage/clubs/1'))).toBe(false);
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('useUnsavedChangesGuard — guardBack(뒤로가기)', () => {
  beforeEach(() => {
    push.mockReset();
    // 이전 페이지 아래에 센티넬을 하나 더 깐다 — 나가기가 두 칸을 가면 'prev' 가 아니라 'older' 에 닿는다.
    window.history.replaceState({ marker: 'older' }, '', '/test-page');
    window.history.pushState({ marker: 'prev' }, '', '/test-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
  });
  afterEach(async () => {
    cleanup();
    clearNavigationPending();
    await settle();
  });

  it('켜지 않은 가드는 뒤로가기 엔트리를 쌓지 않는다(모집·동아리 정보 폼은 그대로)', () => {
    render(<Probe dirty />);
    expect(window.history.state).toEqual({ marker: 'page' });
  });

  it('더러운 동안 뒤로가기를 받아 확인 창을 연다 — 취소하면 다시 받고, 나가기면 이전 페이지로 정확히 한 칸 간다', async () => {
    const user = userEvent.setup();
    render(<Probe dirty guardBack />);
    expect(hasOverlayMarker()).toBe(true);

    await pressBack();
    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();

    // 취소 — 창 엔트리가 회수된 뒤 가드 엔트리를 다시 쌓아 다음 뒤로가기도 받는다.
    await user.click(screen.getByRole('button', { name: '취소' }));
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(hasOverlayMarker()).toBe(true);

    // 다시 쌓은 가드 바로 아래가 페이지 엔트리다 — 죽은 창 엔트리가 끼었으면 건너뛰기로 popstate 가 두 번 온다.
    let popCount = 0;
    const countPop = () => {
      popCount += 1;
    };
    window.addEventListener('popstate', countPop);
    await pressBack();
    window.removeEventListener('popstate', countPop);
    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
    expect(popCount).toBe(1);
    expect(window.history.state).toMatchObject({ marker: 'page' });

    // 나가기 — 창 엔트리 회수 뒤 원래 뒤로가기를 한 번 한다.
    const backSpy = vi.spyOn(window.history, 'back');
    const reclaimed = nextPopState();
    await user.click(screen.getByRole('button', { name: '나가기' }));
    await act(async () => {
      await reclaimed;
    });
    const leftPage = nextPopState();
    await act(async () => {
      await leftPage;
    });
    await settle();

    expect(window.history.state).toEqual({ marker: 'prev' });
    expect(backSpy).toHaveBeenCalledTimes(2);
    expect(push).not.toHaveBeenCalled();
    // 떠나는 중에는 브라우저 경고도 걷는다 — 다른 사이트로 돌아가도 두 번 묻지 않는다.
    const unloadEvent = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(unloadEvent);
    expect(unloadEvent.defaultPrevented).toBe(false);
  });

  it('더러운 채로 화면이 바뀌면(언마운트) 가드 엔트리를 회수하고, 회수 popstate 뒤 그 순간의 스크롤 자리를 되돌린다', async () => {
    const { unmount } = render(<Probe dirty guardBack />);
    expect(hasOverlayMarker()).toBe(true);
    const scrollToSpy = vi.spyOn(window, 'scrollTo');
    // 화면이 바뀌며 페이지가 올려 둔 자리 — jsdom 은 스크롤하지 않아 값만 흉내 낸다.
    const scrollYDescriptor = Object.getOwnPropertyDescriptor(window, 'scrollY');
    Object.defineProperty(window, 'scrollY', { configurable: true, value: 120 });
    onTestFinished(() => {
      if (scrollYDescriptor) Object.defineProperty(window, 'scrollY', scrollYDescriptor);
    });

    const reclaimed = nextPopState();
    unmount();
    await act(async () => {
      await reclaimed;
    });
    // 회수 popstate 전에는 건드리지 않는다 — 브라우저의 스크롤 복원이 그 뒤에 온다.
    expect(scrollToSpy).not.toHaveBeenCalled();
    await settle();

    expect(window.history.state).toEqual({ marker: 'page' });
    expect(scrollToSpy).toHaveBeenCalledWith(window.scrollX, 120);
  });
});

describe('useUnsavedChangesGuard — guardBack 을 켠 신청서 화면(제목·입력칸·링크)', () => {
  // 신청서처럼 제목(tabindex)·입력칸·링크가 있는 화면.
  function FormProbe() {
    const { leaveDialog } = useUnsavedChangesGuard(true, { guardBack: true });
    return (
      <div>
        <h1 tabIndex={-1}>동아리 등록 신청</h1>
        <input aria-label="동아리 이름" />
        <a href="/manage/clubs/1">대시보드</a>
        {leaveDialog}
      </div>
    );
  }

  const scrollYDescriptor = Object.getOwnPropertyDescriptor(window, 'scrollY');
  // jsdom 은 스크롤하지 않는다 — 브라우저가 가진 값만 흉내 낸다.
  function setScrollY(value: number) {
    Object.defineProperty(window, 'scrollY', { configurable: true, value });
  }

  beforeEach(() => {
    push.mockReset();
    window.history.replaceState({ marker: 'older' }, '', '/test-page');
    window.history.pushState({ marker: 'prev' }, '', '/test-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
  });
  afterEach(async () => {
    cleanup();
    clearNavigationPending();
    await settle();
    if (scrollYDescriptor) Object.defineProperty(window, 'scrollY', scrollYDescriptor);
  });

  it('뒤로가기로 창이 열릴 때와 취소 뒤에, 그동안 머문 스크롤 자리로 되돌린다 — 복원이 popstate 전에 끝나 scrollY 가 이미 옛 자리여도', async () => {
    const user = userEvent.setup();
    render(<FormProbe />);
    // 첫 입력(0) 뒤 아래로 내려왔다 — 스크롤 이벤트로 따라간다.
    setScrollY(900);
    window.dispatchEvent(new Event('scroll'));
    // Chromium 처럼 뒤로가기의 스크롤 복원이 popstate 전에 첫 입력 때 자리(0)로 돌려 둔 상황 — 그 scroll 이벤트는 다음 프레임이라 아직 없다.
    setScrollY(0);
    const scrollToSpy = vi.spyOn(window, 'scrollTo');

    await pressBack();
    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
    expect(scrollToSpy).toHaveBeenCalledWith(window.scrollX, 900);

    // 취소 — 창 엔트리 회수의 복원(창을 쌓던 때 자리)도 되돌린다.
    scrollToSpy.mockClear();
    await user.click(screen.getByRole('button', { name: '취소' }));
    await settle();
    expect(scrollToSpy).toHaveBeenCalledWith(window.scrollX, 900);
    expect(hasOverlayMarker()).toBe(true);
  });

  it('뒤로가기로 연 창에서 나가기를 고르면 떠나는 뒤로가기 전에 머문 스크롤 자리로 돌려 둔다 — 창 엔트리 회수가 옛 자리로 돌려 놓아도', async () => {
    const user = userEvent.setup();
    render(<FormProbe />);
    setScrollY(900);
    window.dispatchEvent(new Event('scroll'));
    setScrollY(0);

    await pressBack();
    await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    // 앞 시험의 spy 가 남아 있으면 같은 spy 가 돌아온다 — 이 시험의 호출만 센다.
    const scrollToSpy = vi.spyOn(window, 'scrollTo');
    scrollToSpy.mockClear();
    const backSpy = vi.spyOn(window.history, 'back');
    backSpy.mockClear();
    const reclaimed = nextPopState();
    await user.click(screen.getByRole('button', { name: '나가기' }));
    await act(async () => {
      await reclaimed;
    });
    const leftPage = nextPopState();
    await act(async () => {
      await leftPage;
    });

    // 첫 back() 은 창 엔트리 회수, 마지막 back() 이 떠나는 뒤로가기다 — 그 바로 앞에 자리를 돌린다.
    expect(backSpy).toHaveBeenCalledTimes(2);
    expect(scrollToSpy).toHaveBeenCalledWith(window.scrollX, 900);
    const lastScrollOrder = scrollToSpy.mock.invocationCallOrder.at(-1) ?? 0;
    expect(lastScrollOrder).toBeGreaterThan(backSpy.mock.invocationCallOrder[0] ?? Infinity);
    expect(lastScrollOrder).toBeLessThan(backSpy.mock.invocationCallOrder[1] ?? 0);
    expect(window.history.state).toEqual({ marker: 'prev' });
  });

  it('나가기를 골랐는데 돌아갈 곳이 없어 화면에 남으면(탭의 첫 페이지) 새로고침·링크는 다시 묻는다 — 뒤로가기는 다시 잡지 않아 탭을 닫을 수 있다', async () => {
    const user = userEvent.setup();
    render(<FormProbe />);
    await pressBack();
    await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    // 첫 back() 은 창 엔트리 회수, 그다음 떠나는 back() 은 탭의 첫 페이지처럼 아무 일도 하지 않는다.
    // 앞 시험의 spy 가 인스턴스에 남아 있을 수 있어 원래 함수는 프로토타입에서 가져온다.
    const originalBack = History.prototype.back.bind(window.history);
    const backSpy = vi.spyOn(window.history, 'back');
    backSpy.mockClear();
    backSpy.mockImplementationOnce(originalBack).mockImplementationOnce(() => {});
    onTestFinished(() => backSpy.mockRestore());
    await user.click(screen.getByRole('button', { name: '나가기' }));
    await vi.waitFor(() => expect(backSpy).toHaveBeenCalledTimes(2));

    await vi.waitFor(() => expect(isUnloadBlocked()).toBe(true), { timeout: 3000 });
    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(screen.getByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: '취소' }));
    await settle();
    expect(window.history.state).toEqual({ marker: 'page' });
    expect(isUnloadBlocked()).toBe(true);
  });

  it('나가기로 이미 이전 주소에 닿았으면 로딩이 길어져 폼이 남아 있어도 다시 켜지 않는다', async () => {
    window.history.replaceState({ marker: 'prev' }, '', '/other-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
    const user = userEvent.setup();
    render(<FormProbe />);
    await pressBack();
    await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    await user.click(screen.getByRole('button', { name: '나가기' }));
    await vi.waitFor(() => expect(window.location.pathname).toBe('/other-page'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 1200));
    });
    expect(window.history.state).toEqual({ marker: 'prev' });
    expect(isUnloadBlocked()).toBe(false);
  });

  it('뒤로가기로 연 창을 취소·Escape 로 닫으면 그때 포커스가 있던 입력칸으로, 그 자리가 없으면 페이지 제목으로 되돌린다', async () => {
    const user = userEvent.setup();
    render(<FormProbe />);
    const nameInput = screen.getByRole('textbox', { name: '동아리 이름' });
    nameInput.focus();

    await pressBack();
    await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    await user.click(screen.getByRole('button', { name: '취소' }));
    await settle();
    expect(nameInput).toHaveFocus();

    await pressBack();
    await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    await user.keyboard('{Escape}');
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(nameInput).toHaveFocus();

    // 뒤로가기 때 포커스가 없었으면(body) 페이지 제목으로 간다.
    nameInput.blur();
    await pressBack();
    await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    await user.click(screen.getByRole('button', { name: '취소' }));
    await settle();
    expect(screen.getByRole('heading', { name: '동아리 등록 신청' })).toHaveFocus();
  });

  it('링크로 연 창을 취소하면 다음 뒤로가기 한 번에 다시 묻는다 — 먼저 등록된 OfflineNavigationGuard 의 이동 예약을 풀어 창 엔트리가 회수된다', async () => {
    const user = userEvent.setup();
    // providers 처럼 OfflineNavigationGuard 의 capture 리스너가 먼저 등록된다.
    render(
      <ToastProvider>
        <OfflineNavigationGuard />
        <FormProbe />
      </ToastProvider>,
    );

    await user.click(screen.getByRole('link', { name: '대시보드' }));
    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
    expect(isNavigationPending()).toBe(false);
    await user.click(screen.getByRole('button', { name: '취소' }));
    await settle();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    await pressBack();
    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();
  });

  it('히스토리 메뉴로 여러 칸을 건너 이미 다른 주소에 닿았으면 묻지 않고 보낸다 — 창도 가드 엔트리도 쌓지 않는다', async () => {
    window.history.pushState({ marker: 'other' }, '', '/other-page');
    window.history.pushState({ marker: 'page' }, '', '/test-page');
    render(<FormProbe />);
    expect(hasOverlayMarker()).toBe(true);

    const popped = nextPopState();
    await act(async () => {
      window.history.go(-2);
      await popped;
    });
    await settle();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/other-page');
    expect(window.history.state).toEqual({ marker: 'other' });
  });
});
