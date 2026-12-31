import { cn } from '@/app/_lib/cn';
import { FOCUS_SCROLL_MARGIN_CLASS } from '@/components/progress/ProgressRail';

// DESIGN.md 입력 규약 — 테두리 border-field, 포커스 링 3px ink/15, 높이 44px 이상. 모바일 16px 는 전역 CSS 가 강제한다.
// 포커스 여백은 모바일 아래 고정 진행 바(ProgressRail)에 포커스된 칸이 가리지 않게 한다.
export const REGISTRATION_INPUT_CLASS = cn(
  'block min-h-11 w-full rounded-md border border-field bg-paper px-3.5 py-2.5 text-[15px] text-charcoal transition-colors placeholder:text-charcoal-3 focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15 aria-[invalid=true]:border-coral/50',
  FOCUS_SCROLL_MARGIN_CLASS,
);

// 네이티브 체크박스·라디오 — @tailwindcss/forms 가 없어 accent-ink 와 focus-visible 외곽선만 쓴다(DESIGN.md).
export const REGISTRATION_CHECKBOX_CLASS = cn(
  'size-4 shrink-0 cursor-pointer accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink',
  FOCUS_SCROLL_MARGIN_CLASS,
);
