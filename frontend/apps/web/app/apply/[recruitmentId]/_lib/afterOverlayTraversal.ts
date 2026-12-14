// popstate 를 못 받는 닫힘(회수할 엔트리가 없는 경우)에서 할 일을 놓치지 않을 상한.
const TRAVERSAL_FALLBACK_MS = 400;

/**
 * 오버레이(시트·확인 창)가 닫히며 뒤로가기 닫기(useBackDismiss)가 회수하는 history.back() 의 popstate 뒤 다음 프레임에 run 을 부른다.
 * 브라우저는 그 popstate 뒤 스크롤을 오버레이 열기 전 자리로 복원한다 — 동작 줄이기에서는 닫힘 애니메이션 없이 바로 내려가
 * 닫힘 포커스가 그 복원보다 먼저 일어나 덮이므로, 포커스·스크롤은 복원 뒤로 미룬다. popstate 가 오지 않으면 400ms 폴백.
 * traversed 는 popstate 를 이미 받았거나 기다릴 popstate 가 없을 때 — 다음 프레임에 바로 부른다. 돌려준 함수로 리스너·타이머·프레임을 걷는다.
 */
export function runAfterOverlayTraversal(run: () => void, traversed = false): () => void {
  let fallbackTimer = 0;
  let frameId = 0;
  const runNextFrame = () => {
    frameId = window.requestAnimationFrame(run);
  };
  const handleTraversed = () => {
    window.clearTimeout(fallbackTimer);
    runNextFrame();
  };
  if (traversed) {
    runNextFrame();
  } else {
    window.addEventListener('popstate', handleTraversed, { once: true });
    fallbackTimer = window.setTimeout(() => {
      window.removeEventListener('popstate', handleTraversed);
      runNextFrame();
    }, TRAVERSAL_FALLBACK_MS);
  }
  return () => {
    window.removeEventListener('popstate', handleTraversed);
    window.clearTimeout(fallbackTimer);
    window.cancelAnimationFrame(frameId);
  };
}
