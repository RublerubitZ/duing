'use client';

import { useState } from 'react';

import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

/** 총동연 콘솔의 확인 창이 함께 쓰는 모바일(768px 미만) 모양 — 가장자리 여백, 누르는 높이 44px, 낮은 화면에서는 창 안 스크롤. */
export const CONFIRM_DIALOG_MOBILE_CLASS =
  'max-md:max-h-[calc(100dvh-2rem)] max-md:w-[calc(100%-2rem)] max-md:overflow-y-auto max-md:[&_.btn]:min-h-11';

/** 두 번 두드린 것으로 보는 간격. */
export const DOUBLE_TAP_MS = 300;

/**
 * 모바일에서 창이 막 열렸으면 참 — 확정이 이때는 아무 일도 하지 않는다. 누른 버튼 자리에 확정 버튼이 겹쳐 뜨면
 * 두 번 두드린 것만으로 승인·운영 중단이 나간다. 창이 열릴 때 마운트되는 것에 기댄다.
 */
export function useJustOpenedOnMobile(): () => boolean {
  const isBelowMd = useIsBelowMd();
  const [openedAt] = useState(() => Date.now());
  return () => isBelowMd && Date.now() - openedAt < DOUBLE_TAP_MS;
}
