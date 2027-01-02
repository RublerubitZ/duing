// iOS Safari 는 스와이프로 돌아온 화면의 렌더 트리가 그 기록을 떠날 때의 절반을 넘어야 덮어 둔 그림을 걷고, 못 넘으면 3초를 멈춘다
// (WebKit ViewGestureController). 서랍을 연 채 떠났거나, 고른 탭·쓰던 폼을 잃어 작아진 화면이 여기 걸린다.
// 그래서 돌아온 화면이 떠날 때보다 작으면 모자란 만큼 보이지 않는 빈 요소를 잠깐 두어 문턱을 넘긴다.

const FILLER_LIFETIME_MS = 1000;
// 요소만 세는데 WebKit 은 글자 조각도 센다. 글자 많은 표는 요소의 2.5배였다(2027-01-02 실측) — 두 배를 채우면 4배까지 넘긴다.
const FILLERS_PER_MISSING_ELEMENT = 2;

const leftScreenSizes = new Map<string, number>();
let filler: HTMLElement | null = null;
let awaitingSwipedScreen = false;
let measureTimer: number | undefined;

// GestureEvent 는 WebKit 에만 있다.
const isWebKit = () => 'GestureEvent' in window;

function measureScreen(): number {
  const fillerElements = filler?.isConnected ? filler.childElementCount + 1 : 0;
  return document.getElementsByTagName('*').length - fillerElements;
}

/** href 화면을 떠나는 순간(아직 그 화면이 그려져 있을 때) backDismiss 가 부른다. 그 화면을 재려고 기다리던 것도 그만둔다. */
export function recordLeftScreenSize(href: string): void {
  if (!isWebKit()) return;
  awaitingSwipedScreen = false;
  window.clearTimeout(measureTimer);
  // 같은 주소의 기록이 여럿일 수 있어 가장 컸던 크기를 남긴다.
  leftScreenSizes.set(href, Math.max(leftScreenSizes.get(href) ?? 0, measureScreen()));
}

/** 라우터 캐시를 비울 때 부른다. 돌아온 화면이 로딩부터 그려지므로, 채우지 않고 WebKit 이 다 그려질 때까지 그림을 덮어 두게 둔다. */
export function forgetLeftScreenSizes(): void {
  leftScreenSizes.clear();
}

/** 사용자의 뒤로·앞으로 이동이 도착한 순간 backDismiss 가 부른다. 화면은 아직 떠난 화면이라 커밋을 기다린다. */
export function awaitSwipedScreen(event: PopStateEvent): void {
  // 스와이프 애니메이션 중에 난 popstate 만 참이고 뒤로 버튼·코드 이동은 거짓이다(iOS 18.6·26.5·27.3 실측).
  // 값이 없는 iOS 17 이하는 가를 수 없어 스와이프로 본다.
  awaitingSwipedScreen = isWebKit() && event.hasUAVisualTransition !== false;
}

/** Next 가 이동을 커밋할 때 backDismiss 가 부른다. 돌아온 화면이 작으면 채운다. */
export function fillCommittedScreen(): void {
  if (!awaitingSwipedScreen) return;
  awaitingSwipedScreen = false;
  // Next 는 React 가 DOM 을 바꾸기 직전, 같은 태스크에서 커밋을 알린다 — 다음 태스크면 돌아온 화면(캐시에 없으면 로딩 뼈대)이다.
  measureTimer = window.setTimeout(() => {
    const missingElements = (leftScreenSizes.get(window.location.href) ?? 0) - measureScreen();
    if (missingElements <= 0) return;
    const addedFiller = document.createElement('div');
    addedFiller.style.cssText = 'position:fixed;visibility:hidden;contain:strict';
    addedFiller.innerHTML = '<i></i>'.repeat(missingElements * FILLERS_PER_MISSING_ELEMENT);
    filler?.remove();
    document.body.append(addedFiller);
    filler = addedFiller;
    // 그려지기 전에 치우면 문턱을 못 넘는다 — 바쁜 기기에서는 그리기가 1초 넘게 밀릴 수 있어 그려진 뒤부터 센다.
    window.requestAnimationFrame(() =>
      window.setTimeout(() => {
        addedFiller.remove();
        if (filler === addedFiller) filler = null;
      }, FILLER_LIFETIME_MS),
    );
  }, 0);
}
