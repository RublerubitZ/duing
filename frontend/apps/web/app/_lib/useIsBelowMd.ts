'use client';

import { useSyncExternalStore } from 'react';

// Tailwind md 의 정확한 여집합으로 판정한다 — (max-width: 767px) 로 쓰면 767~768px 소수 폭이 CSS 와 어긋난다(#1480).
const MD_QUERY = '(min-width: 768px)';

// matchMedia 가 없는 환경(jsdom 등)은 데스크탑으로 본다 — 광고 단위를 마운트하지 않는 쪽이 안전하다.
const hasMatchMedia = () => typeof window.matchMedia === 'function';

/** 지금 모바일 폭인지 한 번 읽는다 — 렌더 밖(타이머 안)에서만 쓴다. 렌더에서는 아래 훅을 쓴다. */
export const isBelowMdNow = () => hasMatchMedia() && !window.matchMedia(MD_QUERY).matches;

function subscribeToViewport(onChange: () => void) {
  if (!hasMatchMedia()) return () => {};
  const mediaQueryList = window.matchMedia(MD_QUERY);
  mediaQueryList.addEventListener('change', onChange);
  return () => mediaQueryList.removeEventListener('change', onChange);
}

/**
 * 모바일 폭(Tailwind md 미만)인지 — 모양만 다르면 md: 프리픽스(CSS)로 가르고, 이 값은 한쪽만 마운트해야 하는 것에 쓴다
 * (광고 단위: 숨은 자리에 요청하면 폭 0 오류가 난다 / 시트: 포털이라 CSS 로 숨길 수 없다).
 * 서버·하이드레이션 첫 프레임은 false 다(useIsMobileViewport 전례) — 마운트 뒤 구독으로 맞춘다.
 */
export function useIsBelowMd(): boolean {
  return useSyncExternalStore(
    subscribeToViewport,
    isBelowMdNow,
    () => false,
  );
}
