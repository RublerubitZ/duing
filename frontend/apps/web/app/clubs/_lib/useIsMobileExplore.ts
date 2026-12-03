'use client';

import { useSyncExternalStore } from 'react';

// 탐색 화면의 모바일 목록(md:hidden)이 보이는 폭 — Tailwind md 미만(<768px).
const MOBILE_EXPLORE_QUERY = '(max-width: 767px)';

// matchMedia 가 없는 환경(jsdom 등)은 데스크탑으로 본다 — 광고 단위를 마운트하지 않는 쪽이 안전하다.
const hasMatchMedia = () => typeof window.matchMedia === 'function';

function subscribeToViewport(onChange: () => void) {
  if (!hasMatchMedia()) return () => {};
  const mediaQueryList = window.matchMedia(MOBILE_EXPLORE_QUERY);
  mediaQueryList.addEventListener('change', onChange);
  return () => mediaQueryList.removeEventListener('change', onChange);
}

/**
 * 모바일 목록이 실제로 보이는 폭인지 — 레이아웃은 md: 프리픽스(CSS)가 가르고, 이 값은 보이는 쪽에만 마운트해야 하는 것
 * (광고 단위: 숨은 자리에 요청하면 폭 0 오류가 나고 요청만 낭비된다)에 쓴다.
 * 서버·하이드레이션 첫 프레임은 false 다(useIsMobileViewport 전례) — 마운트 뒤 구독으로 맞춘다.
 */
export function useIsMobileExplore(): boolean {
  return useSyncExternalStore(
    subscribeToViewport,
    () => hasMatchMedia() && window.matchMedia(MOBILE_EXPLORE_QUERY).matches,
    () => false,
  );
}
