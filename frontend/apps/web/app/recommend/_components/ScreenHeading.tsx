import type { ReactNode } from 'react';

import { cn } from '@/app/_lib/cn';

// 모듈 함수라 다시 그려도 ref 가 바뀌지 않는다 — 화면이 처음 붙을 때 한 번만 옮긴다.
function moveToScreenStart(heading: HTMLHeadingElement | null) {
  if (heading === null) return;
  window.scrollTo({ top: 0 });
  heading.focus({ preventScroll: true });
}

type Props = {
  /** 이 화면에서 누른 결과로 바뀐 화면인지. 다른 화면에서 돌아온 때는 초점과 스크롤을 건드리지 않는다. */
  takesFocus: boolean;
  className?: string;
  children: ReactNode;
};

/** 같은 주소에서 통째로 바뀌는 화면의 제목 — 누른 버튼이 사라지므로 초점을 여기로 옮긴다. */
export function ScreenHeading({ takesFocus, className, children }: Props) {
  return (
    <h1
      ref={takesFocus ? moveToScreenStart : undefined}
      tabIndex={-1}
      className={cn('break-keep text-[24px] font-bold leading-tight tracking-tightest text-ink-deep outline-none', className)}
    >
      {children}
    </h1>
  );
}
