import { act, cleanup, render } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { installBackDismiss, useBackDismiss } from '@/app/_lib/backDismiss';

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

// 주소가 먼저 바뀌고(popstate) 이어서 돌아온 화면이 그려진다.
async function traverse(move: () => void, screenSize: number) {
  await act(async () => {
    const popped = new Promise((resolve) => {
      window.addEventListener('popstate', resolve, { once: true });
    });
    move();
    await popped;
  });
  showScreen(screenSize);
}

const swipeBack = (screenSize: number) => traverse(() => window.history.back(), screenSize);
const swipeForward = (screenSize: number) => traverse(() => window.history.forward(), screenSize);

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
    vi.unstubAllGlobals();
  });

  it('돌아온 화면이 떠날 때보다 작으면 줄어든 요소 수의 두 배를 채운다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);

    await swipeBack(20);
    expect(fillerSize()).toBe(0); // 다시 그려질 시간을 준 뒤에 잰다
    await sleep(350);

    expect(fillerSize()).toBe((50 - 20) * 2);
  });

  it('채운 요소는 1초 뒤에 치운다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);
    await swipeBack(20);
    await sleep(350);
    expect(findFillers()).toHaveLength(1);

    await sleep(1_050);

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
    await sleep(1_500);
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
    await sleep(350);

    expect(findFillers()).toHaveLength(0);
  });

  it('아주 큰 화면을 본 뒤에도 다른 화면으로 돌아올 때는 그 화면이 줄어든 만큼만 채운다', async () => {
    showScreen(30);
    navigateTo(`${base}/huge`, 3_000);
    navigateTo(`${base}/detail`, 10);
    await swipeBack(3_000);

    await swipeBack(20);
    await sleep(350);

    expect(fillerSize()).toBe((30 - 20) * 2);
  });

  it('연달아 두 번 돌아와도 마지막 화면만 한 번 채우고, 치운 뒤 남는 요소가 없다', async () => {
    showScreen(50);
    navigateTo(`${base}/second`, 40);
    navigateTo(`${base}/third`, 10);

    await swipeBack(15);
    await swipeBack(20);
    await sleep(350);

    expect(findFillers()).toHaveLength(1);
    expect(fillerSize()).toBe((50 - 20) * 2);
    await sleep(1_050);
    expect(findFillers()).toHaveLength(0);
  });

  it('채운 요소는 떠날 때 크기로 세지 않는다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);
    await swipeBack(20);
    await sleep(350);
    navigateTo(`${base}/detail`, 10);

    await swipeBack(20);
    await sleep(350);

    expect(fillerSize()).toBe((50 - 20) * 2);
  });

  it('앞으로 스와이프해 돌아온 화면도 떠날 때보다 작으면 채운다', async () => {
    showScreen(10);
    navigateTo(`${base}/detail`, 10);
    showScreen(60); // 탭을 눌러 커진 채로 뒤로 간다
    await swipeBack(10);

    await swipeForward(10);
    await sleep(350);

    expect(fillerSize()).toBe((60 - 10) * 2);
  });

  it('스와이프가 아닌 뒤로가기(뒤로 버튼·코드 이동)에는 채우지 않는다', async () => {
    showScreen(50);
    navigateTo(`${base}/detail`, 10);
    // 브라우저가 이미 화면을 넘겨 보였는지 — 스와이프면 참이다. jsdom 에는 없어 직접 단다.
    Object.defineProperty(PopStateEvent.prototype, 'hasUAVisualTransition', { configurable: true, value: false });
    try {
      await swipeBack(20);
      await sleep(350);
      expect(findFillers()).toHaveLength(0);
    } finally {
      Reflect.deleteProperty(PopStateEvent.prototype, 'hasUAVisualTransition');
    }
  });

  it('WebKit 이 아닌 브라우저에서는 아무것도 하지 않는다', async () => {
    vi.unstubAllGlobals();
    showScreen(50);
    navigateTo(`${base}/detail`, 10);

    await swipeBack(20);
    await sleep(350);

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

    it('서랍을 연 채 이동했다 돌아오면 서랍까지 잰 크기에서 모자란 만큼 채운다', async () => {
      showScreen(20);
      const { unmount, container } = render(<Drawer onClose={vi.fn()} />);
      const sizeWithDrawer = container.getElementsByTagName('*').length + 1;
      window.history.pushState({ __NA: true }, '', `${base}/detail`);
      unmount();
      container.remove();
      showScreen(300); // 떠난 화면이 더 커도 돌아갈 화면의 기록을 덮지 않는다

      await swipeBack(20); // 서랍 기록 → 그 아래 화면까지 두 번 건넌다
      await sleep(350);

      expect(window.location.pathname).toBe(`${base}/start`);
      expect(window.history.state.__overlayId).toBeUndefined();
      expect(fillerSize()).toBe(sizeWithDrawer * 2);
    });

    it('서랍을 스와이프로 닫으면 서랍만 닫히고, 채운 요소도 남지 않는다', async () => {
      const handleClose = vi.fn();
      showScreen(20);
      const { queryByTestId } = render(<Drawer onClose={handleClose} />);

      await traverse(() => window.history.back(), 20);
      await sleep(1_400);

      expect(handleClose).toHaveBeenCalledTimes(1);
      expect(queryByTestId('drawer')).toBeNull();
      expect(window.location.pathname).toBe(`${base}/start`);
      expect(findFillers()).toHaveLength(0);
    });
  });
});
