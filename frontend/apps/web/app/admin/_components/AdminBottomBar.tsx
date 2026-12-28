import type { ReactNode } from 'react';

import { cn } from '@/app/_lib/cn';

type Props = {
  label: string;
  /** 바의 버튼이 실패한 까닭. */
  error?: string | null;
  children: ReactNode;
};

/** 총동연 상세의 모바일(768px 미만) 아래 고정 바 — 처리 버튼을 긴 본문 끝까지 내리지 않고 누른다. */
export function AdminBottomBar({ label, error, children }: Props) {
  return (
    <>
      {/* 본문 끝이 바에 가려지지 않게 하는 자리 — 화면의 아래 여백 40px 에 더해진다. 실패 문구가 뜨면 바가 그만큼 높아진다. */}
      <div
        aria-hidden
        className={cn(
          'md:hidden',
          error ? 'h-[calc(6.5rem+env(safe-area-inset-bottom))]' : 'h-[calc(2.5rem+env(safe-area-inset-bottom))]',
        )}
      />
      <div
        role="region"
        aria-label={label}
        data-bottom-bar
        className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper px-4 pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {error && (
          <p role="alert" className="pt-3 text-sm text-coral-deep">
            {error}
          </p>
        )}
        <div className="flex gap-2 py-3 [&>button:last-of-type]:flex-[1.4] [&>button]:min-h-12 [&>button]:flex-1 [&>button]:py-0">
          {children}
        </div>
      </div>
    </>
  );
}
