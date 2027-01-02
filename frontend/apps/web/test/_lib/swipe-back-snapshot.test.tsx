import { act, cleanup, render, renderHook } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installBackDismiss, useBackDismiss } from '@/app/_lib/backDismiss';
import { useGuardedRouter } from '@/app/_lib/useGuardedRouter';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// 빈 요소 상자 — body 바로 아래에 붙는, <i> 만 든 숨은 상자다.
function findFillers(): HTMLElement[] {
  return Array.from(document.body.children).filter(
    (child): child is HTMLElement => child instanceof HTMLElement && child.firstElementChild?.tagName === 'I',
  );
}

function fillerSize(): number {
  return findFillers().reduce((total, filler) => total + filler.childElementCount, 0);
}

// 요소 count 개짜리 화면으로 바꾼다(상자 1개 + 안쪽 요소).
function showScreen(count: number) {
  const screenRoot = document.createElement('main');
  screenRoot.innerHTML = '<p></p>'.repeat(count - 1);
  document.querySelector('main')?.remove();
  document.body.append(screenRoot);
}

// Next 의 이동 커밋 — 주소를 바꾼 뒤 새 화면이 그려진다.
function navigateTo(path: string, screenSize: number) {
  window.history.pushState({ __NA: true }, '', path);
  showScreen(screenSize);
}

const sleep = (milliseconds: number) =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, milliseconds));
  });

// 주소가 바뀐 순간(popstate)에는 아직 떠난 화면이 그려져 있다.
function popTo(move: () => void, hops = 1) {
  return act(async () => {
    await new Promise<void>((resolve) => {
      let remainingHops = hops;
      const handlePop = () => {
        remainingHops -= 1;
        if (remainingHops > 0) return;
        window.removeEventListener('popstate', handlePop);
        resolve();
      };
      window.addEventListener('popstate', handlePop);
      move();
    });
  });
}

// Next 의 뒤로·앞으로 커밋 — 기록을 다시 쓴 직후 같은 태스크에서 화면이 바뀐다.
function commitScreen(count: number) {
  window.history.replaceState({ ...window.history.state, __NA: true }, '');
  showScreen(count);
}

const goBack = () => window.history.back();
const nextTask = () => sleep(20);

async function swipeBack(screenSize: number) {
  await popTo(goBack);
  commitScreen(screenSize);
  await nextTask();
}

// 브라우저가 화면을 이미 넘겨 보인 이동인지 — 스와이프면 참이다. jsdom 에는 없어 직접 단다.
function stubSwipeFlag(readFlag: () => boolean) {
  Object.defineProperty(PopStateEvent.prototype, 'hasUAVisualTransition', { configurable: true, get: readFlag });
}

// 기록은 주소별로 남으므로 테스트마다 다른 주소를 쓴다.
let testIndex = 0;
let base = '';

describe('스와이프로 돌아온 화면의 빈 요소 채우기', () => {
  beforeEach(() => {
    vi.stubGlobal('GestureEvent', class {});
    installBackDismiss();
    testIndex += 1;
    base = `/swipe-${testIndex}`;
    window.history.pushState({ __NA: true }, '', `${base}/start`);
  });

  afterEach(async () => {
    cleanup();
    await sleep(50); // 언마운트한 서랍이 건 뒤로가기를 흘려보낸다
    document.body.innerHTML = '';
    Reflect.deleteProperty(PopStateEvent.prototype, 'hasUAVisualTransition');
    vi.unstubAllGlobals();
  });

  it('돌아온 화면이 떠날 때보다 작으면 줄어든 요소 수의 두 배를 채운다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);

    await swipeBack(20);

    expect(fillerSize()).toBe((50 - 20) * 2);
  });

  it('돌아온 화면이 늦게 그려지면 그 전에는 채우지 않고, 그려진 뒤 그 화면을 재서 채운다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);

    await popTo(goBack);
    await sleep(800); // 아직 떠난 화면이 그려져 있다
    expect(findFillers()).toHaveLength(0);

    commitScreen(20);
    await nextTask();
    expect(fillerSize()).toBe((50 - 20) * 2);
  });

  it('돌아온 화면이 그려지기 전에 다른 화면으로 떠나면 채우지 않는다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 40);
    navigateTo(`${base}/start`, 10);
    await popTo(goBack);

    navigateTo(`${base}/start`, 10);
    commitScreen(10); // 새로 간 화면의 커밋 — 뒤로가기로 온 화면이 아니다
    await nextTask();

    expect(findFillers()).toHaveLength(0);
  });

  it('돌아온 화면을 재기 직전에 다른 화면으로 떠나면 채우지 않는다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 40);
    navigateTo(`${base}/start`, 10);
    await popTo(goBack);

    commitScreen(40);
    navigateTo(`${base}/start`, 10);
    await nextTask();

    expect(findFillers()).toHaveLength(0);
  });

  it('채운 요소는 1초 뒤에 치운다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);
    await swipeBack(20);
    await sleep(800);
    expect(findFillers()).toHaveLength(1);

    await sleep(300);

    expect(findFillers()).toHaveLength(0);
  });

  it('기기가 바빠 채운 요소가 아직 그려지지 못했으면, 그려진 뒤부터 1초를 센다', async () => {
    const pendingFrames: FrameRequestCallback[] = [];
    const requestFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
      return pendingFrames.push(callback);
    });
    showScreen(50);
    navigateTo(`${base}/detail`, 10);
    await swipeBack(20);
    await sleep(1_200);
    expect(findFillers()).toHaveLength(1);

    pendingFrames.forEach((runFrame) => runFrame(performance.now()));
    await sleep(1_050);

    expect(findFillers()).toHaveLength(0);
    requestFrame.mockRestore();
  });

  it('떠날 때만큼 다시 그려진 화면에는 채우지 않는다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);

    await swipeBack(50);

    expect(findFillers()).toHaveLength(0);
  });

  it('아주 큰 화면을 본 뒤에도 다른 화면으로 돌아올 때는 그 화면이 줄어든 만큼만 채운다', async () => {
    showScreen(30);
    navigateTo(`${base}/huge`, 3_000);
    navigateTo(`${base}/detail`, 10);
    await swipeBack(3_000);

    await swipeBack(20);

    expect(fillerSize()).toBe((30 - 20) * 2);
  });

  it('같은 주소를 크게도 작게도 떠났으면 가장 컸던 크기를 기준으로 채운다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);
    navigateTo(`${base}/start`, 20);
    navigateTo(`${base}/detail`, 10);

    await swipeBack(20);

    expect(fillerSize()).toBe((50 - 20) * 2);
  });

  it('연달아 두 번 돌아와도 마지막 화면만 한 번 채우고, 치운 뒤 남는 요소가 없다', async () => {
    showScreen(50);
    navigateTo(`${base}/second`, 40);
    navigateTo(`${base}/third`, 10);

    await swipeBack(15);
    await swipeBack(20);

    expect(findFillers()).toHaveLength(1);
    expect(fillerSize()).toBe((50 - 20) * 2);
    await sleep(1_100);
    expect(findFillers()).toHaveLength(0);
  });

  it('채운 요소는 떠날 때 크기로도, 돌아온 화면의 크기로도 세지 않는다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);
    await swipeBack(20);
    navigateTo(`${base}/detail`, 10); // 채운 요소(60개)가 남아 있을 때 다시 떠난다

    await swipeBack(20);

    expect(fillerSize()).toBe((50 - 20) * 2);
  });

  it('앞으로 스와이프해 돌아온 화면도 떠날 때보다 작으면 채운다', async () => {
    showScreen(10);
    navigateTo(`${base}/detail`, 10);
    showScreen(60); // 탭을 눌러 커진 채로 뒤로 간다
    await swipeBack(10);

    await popTo(() => window.history.forward());
    commitScreen(10);
    await nextTask();

    expect(fillerSize()).toBe((60 - 10) * 2);
  });

  it('스와이프가 아닌 뒤로가기(뒤로 버튼·코드 이동)에는 채우지 않는다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);
    stubSwipeFlag(() => false);

    await swipeBack(20);

    expect(findFillers()).toHaveLength(0);
  });

  it('라우터 캐시를 비운 뒤(로그아웃) 돌아온 로딩 화면에는 채우지 않는다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);
    renderHook(() => useGuardedRouter()).result.current.refresh();

    await swipeBack(20);

    expect(findFillers()).toHaveLength(0);
  });

  it('WebKit 이 아닌 브라우저에서는 아무것도 하지 않는다', async () => {
    vi.unstubAllGlobals();
    showScreen(50);
    navigateTo(`${base}/detail`, 10);

    await swipeBack(20);

    expect(findFillers()).toHaveLength(0);
  });

  describe('서랍', () => {
    function Drawer({ onClose }: { onClose: () => void }) {
      const [open, setOpen] = useState(true);
      useBackDismiss(open, () => {
        onClose();
        setOpen(false);
      });
      return open ? <div data-testid="drawer" dangerouslySetInnerHTML={{ __html: '<b></b>'.repeat(40) }} /> : null;
    }

    // 서랍 안 링크로 떠났다가 돌아오면 서랍이 남긴 기록에 먼저 닿고, 앱이 한 번 더 뒤로 가 원래 화면에 닿는다.
    async function leaveFromDrawerAndReturn(leftScreenSize: number) {
      showScreen(20);
      const { unmount, container } = render(<Drawer onClose={vi.fn()} />);
      const drawerSize = container.getElementsByTagName('*').length + 1;
      window.history.pushState({ __NA: true }, '', `${base}/detail`);
      unmount();
      container.remove();
      showScreen(leftScreenSize);

      await popTo(goBack, 2);
      commitScreen(20);
      await nextTask();
      expect(window.location.pathname).toBe(`${base}/start`);
      return drawerSize;
    }

    it('서랍을 연 채 이동했다 돌아오면 서랍까지 잰 크기에서 모자란 만큼 채운다', async () => {
      const drawerSize = await leaveFromDrawerAndReturn(300); // 떠난 화면이 더 커도 돌아갈 화면의 기록을 덮지 않는다

      expect(fillerSize()).toBe(drawerSize * 2);
    });

    it('이어진 두 번째 이동이 스와이프로 표시되지 않아도 첫 이동이 스와이프면 채운다', async () => {
      let flagReads = 0;
      stubSwipeFlag(() => {
        flagReads += 1;
        return flagReads === 1;
      });

      const drawerSize = await leaveFromDrawerAndReturn(10);

      expect(fillerSize()).toBe(drawerSize * 2);
    });

    it('돌아온 화면이 커밋된 직후 서랍이 기록을 쌓아도 채운다', async () => {
      showScreen(200);
      navigateTo(`${base}/detail`, 10);
      await popTo(goBack);
      commitScreen(20);
      const { container } = render(<Drawer onClose={vi.fn()} />);
      const drawerSize = container.getElementsByTagName('*').length + 1;
      await nextTask();

      expect(fillerSize()).toBe((200 - 20 - drawerSize) * 2);
    });

    it('Next 의 커밋이 아닌 기록 고쳐쓰기에는 재지 않는다', async () => {
      showScreen(50);
      navigateTo(`${base}/detail`, 10);
      await popTo(goBack);
      window.history.replaceState({ scroll: 1 }, '');
      await nextTask();
      expect(findFillers()).toHaveLength(0);

      commitScreen(20);
      await nextTask();
      expect(fillerSize()).toBe((50 - 20) * 2);
    });

    it('한 번 잰 뒤에는 다음 커밋에 다시 재지 않는다', async () => {
      showScreen(50);
      navigateTo(`${base}/detail`, 10);
      await swipeBack(50);
      commitScreen(20);
      await nextTask();

      expect(findFillers()).toHaveLength(0);
    });

    it('서랍을 스와이프로 닫으면 서랍만 닫히고, 채운 요소도 남지 않는다', async () => {
      const handleClose = vi.fn();
      showScreen(20);
      const { queryByTestId } = render(<Drawer onClose={handleClose} />);

      await popTo(goBack);
      commitScreen(20);
      await sleep(1_100);

      expect(handleClose).toHaveBeenCalledTimes(1);
      expect(queryByTestId('drawer')).toBeNull();
      expect(window.location.pathname).toBe(`${base}/start`);
      expect(findFillers()).toHaveLength(0);
    });
  });
});
