// 두 번 두드리기 막기는 두 콘솔이 함께 쓴다 — 총동연 창은 모양 클래스와 함께 여기서 가져다 쓴다.
export { DOUBLE_TAP_MS, useDoubleTapGuard, useJustOpenedOnMobile } from '@/app/_lib/doubleTapGuard';

/** 총동연 콘솔의 확인 창이 함께 쓰는 모바일(768px 미만) 모양 — 가장자리 여백, 누르는 높이 44px, 낮은 화면에서는 창 안 스크롤. */
export const CONFIRM_DIALOG_MOBILE_CLASS =
  'max-md:max-h-[calc(100dvh-2rem)] max-md:w-[calc(100%-2rem)] max-md:overflow-y-auto max-md:[&_.btn]:min-h-11';

/** 오른쪽 상세 시트가 함께 쓰는 모바일 모양 — 버튼과 내장 닫기를 44px 로(닫기는 그림 자리 그대로), 아래 여백은 안전 영역까지. */
export const SIDE_SHEET_MOBILE_CLASS =
  'max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))] max-md:[&>button]:right-[7px] max-md:[&>button]:top-[7px] max-md:[&>button]:p-[13px] max-md:[&_.btn]:min-h-11';
