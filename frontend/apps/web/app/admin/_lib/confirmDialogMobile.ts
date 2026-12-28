'use client';

import { useEffect, useRef, useState } from 'react';

import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

/** 총동연 콘솔의 확인 창이 함께 쓰는 모바일(768px 미만) 모양 — 가장자리 여백, 누르는 높이 44px, 낮은 화면에서는 창 안 스크롤. */
export const CONFIRM_DIALOG_MOBILE_CLASS =
  'max-md:max-h-[calc(100dvh-2rem)] max-md:w-[calc(100%-2rem)] max-md:overflow-y-auto max-md:[&_.btn]:min-h-11';

/** 오른쪽 상세 시트가 함께 쓰는 모바일 모양 — 버튼과 내장 닫기를 44px 로(닫기는 그림 자리 그대로), 아래 여백은 안전 영역까지. */
export const SIDE_SHEET_MOBILE_CLASS =
  'max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))] max-md:[&>button]:right-[7px] max-md:[&>button]:top-[7px] max-md:[&>button]:p-[13px] max-md:[&_.btn]:min-h-11';

/** 두 번 두드린 것으로 보는 간격. */
export const DOUBLE_TAP_MS = 300;

/**
 * 모바일에서 창이 막 열렸으면 참 — 확정이 이때는 아무 일도 하지 않는다. 누른 버튼 자리에 확정 버튼이 겹쳐 뜨면
 * 두 번 두드린 것만으로 승인·운영 중단이 나간다. 창이 열릴 때 마운트되는 것에 기댄다. 절댓값은 아래와 같은 이유다.
 */
export function useJustOpenedOnMobile(): () => boolean {
  const isBelowMd = useIsBelowMd();
  const [openedAt] = useState(() => Date.now());
  return () => isBelowMd && Math.abs(Date.now() - openedAt) < DOUBLE_TAP_MS;
}

/**
 * 지금부터 300ms 동안의 누름을 삼킨다. window 캡처라 document 에서 링크 누름을 이동으로 적는 OfflineNavigationGuard 보다
 * 먼저 멈춘다. 때가 지난 뒤 첫 누름에서 스스로 떨어지고, 기기 시계가 뒤로 가도 계속 삼키지 않게 절댓값으로 잰다.
 */
const swallowClicksBriefly = () => {
  const startedAt = Date.now();
  const swallowClick = (event: Event) => {
    if (Math.abs(Date.now() - startedAt) >= DOUBLE_TAP_MS) {
      window.removeEventListener('click', swallowClick, true);
      return;
    }
    event.preventDefault();
    event.stopPropagation();
  };
  window.addEventListener('click', swallowClick, true);
};

/**
 * 모바일에서 두 번 두드리기를 창 전체에서 막는다 — SheetContent·DialogContent 에 펼쳐 넣는다. 카드 전체를 눌러 여는 시트는
 * 둘째 탭이 그 자리에 뜬 번호 확인(감사 로그)·링크에 떨어지고, 닫기를 두 번 두드리면 창이 바로 사라져 아래 헤더의 알림으로 넘어간다.
 */
export function useDoubleTapGuard() {
  const isBelowMd = useIsBelowMd();
  const isJustOpened = useJustOpenedOnMobile();

  // 폭은 ref 로 읽는다 — 의존성에 넣으면 창을 연 채 화면을 돌릴 때도 삼킨다. 열리고 닫힐 때만 삼켜야 한다.
  const isBelowMdRef = useRef(isBelowMd);
  useEffect(() => {
    isBelowMdRef.current = isBelowMd;
  }, [isBelowMd]);
  useEffect(() => {
    if (isBelowMdRef.current) swallowClicksBriefly();
    return () => {
      if (isBelowMdRef.current) swallowClicksBriefly();
    };
  }, []);

  return {
    // 마우스의 바깥 누름은 click 을 기다리지 않는다(터치는 click 까지 기다려 위에서 이미 삼켜진다).
    onPointerDownOutside: (event: Event) => {
      if (isJustOpened()) event.preventDefault();
    },
  };
}
