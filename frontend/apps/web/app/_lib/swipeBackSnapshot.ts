// iOS Safari 는 스와이프로 돌아온 화면의 렌더 트리가 그 기록을 떠날 때의 절반을 넘어야 덮어 둔 그림을 걷고, 못 넘으면 3초를 멈춘다
// (WebKit ViewGestureController). 서랍을 연 채 떠났거나, 고른 탭·쓰던 폼을 잃어 작아진 화면이 여기 걸린다.
// 그래서 돌아온 화면이 떠날 때보다 작으면 모자란 만큼 보이지 않는 빈 요소를 잠깐 두어 문턱을 넘긴다.

// 돌아온 화면이 다시 그려질 틈을 주고 잰다 — 더 일찍 재면 떠난 화면을 셀 수 있다. iOS 26 부터는 스와이프 애니메이션(약 0.45초)이
// 끝나기 전이라 기다림이 없고, 더 빨리 끝나는 iOS 18 에서는 이만큼 기다린다.
const MEASURE_DELAY_MS = 300;
const FILLER_LIFETIME_MS = 1000;
// 요소만 세는데 WebKit 은 글자 조각도 센다. 글자 많은 표는 요소의 2.5배였다(2027-01-02 실측) — 두 배를 채우면 4배까지 넘긴다.
const FILLERS_PER_MISSING_ELEMENT = 2;

const leftScreenSizes = new Map<string, number>();
let filler: HTMLElement | null = null;
let measureTimer: number | undefined;

// GestureEvent 는 WebKit 에만 있다.
const isWebKit = () => 'GestureEvent' in window;

function measureScreen(): number {
  const fillerElements = filler?.isConnected ? filler.childElementCount + 1 : 0;
  return document.getElementsByTagName('*').length - fillerElements;
}

/** href 화면을 떠나는 순간(아직 그 화면이 그려져 있을 때) backDismiss 가 부른다. */
export function recordLeftScreenSize(href: string): void {
  if (!isWebKit()) return;
  leftScreenSizes.set(href, Math.max(leftScreenSizes.get(href) ?? 0, measureScreen()));
}

/** 뒤로·앞으로 이동이 도착한 순간 backDismiss 가 부른다. */
export function releaseSwipeSnapshot(event: PopStateEvent): void {
  // 뒤로 버튼·코드 이동은 거짓이고 스와이프는 참이다(iOS 18.6·26.5·27.3 실측). 값이 없는 옛 Safari 는 스와이프로 본다.
  if (!isWebKit() || event.hasUAVisualTransition === false) return;
  const arrivedHref = window.location.href;
  window.clearTimeout(measureTimer);
  measureTimer = window.setTimeout(() => {
    const missingElements = (leftScreenSizes.get(arrivedHref) ?? 0) - measureScreen();
    if (missingElements <= 0) return;
    const addedFiller = document.createElement('div');
    addedFiller.style.cssText = 'position:fixed;visibility:hidden;contain:strict';
    addedFiller.innerHTML = '<i></i>'.repeat(missingElements * FILLERS_PER_MISSING_ELEMENT);
    filler?.remove();
    document.body.append(addedFiller);
    filler = addedFiller;
    // 그려지기 전에 치우면 문턱을 못 넘는다 — 바쁜 기기에서는 그리기가 1초 넘게 밀릴 수 있어 그려진 뒤부터 센다.
    window.requestAnimationFrame(() => window.setTimeout(() => addedFiller.remove(), FILLER_LIFETIME_MS));
  }, MEASURE_DELAY_MS);
}
