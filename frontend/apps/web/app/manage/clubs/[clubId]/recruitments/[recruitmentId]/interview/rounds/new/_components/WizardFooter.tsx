import type { ReactNode } from 'react';

import { cn } from '@/app/_lib/cn';

type Props = {
  /** 데스크탑에서 쓰던 끝줄 배치 */
  className: string;
  children: ReactNode;
};

/**
 * 단계 끝줄 — 모바일(768px 미만)에서만 화면 아래에 붙는다. 같은 DOM 을 클래스로만 옮겨,
 * 2단계 버튼은 폼 안에 남아 엔터로 제출되고 화면을 돌려도 적던 값이 그대로다.
 */
export function WizardFooter({ className, children }: Props) {
  return (
    <div
      data-bottom-bar
      className={cn(
        className,
        'max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:gap-3 max-md:border-t max-md:border-line max-md:bg-paper max-md:px-4 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-md:pt-3 max-md:[&>button]:min-h-12 max-md:[&>button]:flex-1 max-md:[&>button]:justify-center max-md:[&>button]:font-semibold',
      )}
    >
      {children}
    </div>
  );
}
