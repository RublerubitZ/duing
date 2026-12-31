import type { ReactNode } from 'react';

import { cn } from '@/app/_lib/cn';

type SectionCardProps = {
  number: number;
  title: string;
  description?: string;
  /** 768px 미만에서만 달라지는 모양 — flat 은 상자를 풀고 제목을 눈에서만 감춘다, compact 는 안쪽 여백을 줄이고 번호를 감춘다. */
  mobile?: 'flat' | 'compact';
  children: ReactNode;
};

/** 목업의 번호 배지 카드 (§6.1). 배지·제목 행 + 32px 들여쓴 본문. */
export function SectionCard({ number, title, description, mobile, children }: SectionCardProps) {
  return (
    <section
      className={cn(
        'mb-4 rounded-[18px] bg-white p-[22px] forced-colors:border',
        mobile === 'flat' && 'max-md:bg-transparent max-md:p-0 max-md:forced-colors:border-0',
        mobile === 'compact' && 'max-md:p-4',
      )}
    >
      <div
        className={cn(
          'flex items-baseline gap-2.5',
          description ? 'mb-1' : 'mb-4',
          mobile === 'flat' && 'max-md:sr-only',
        )}
      >
        <span
          className={cn(
            'grid h-[22px] w-[22px] shrink-0 place-items-center rounded-full bg-sage-mist tabular-nums text-[12px] font-extrabold text-ink-deep',
            mobile === 'compact' && 'max-md:hidden',
          )}
        >
          {number}
        </span>
        <h3 className="text-[16px] font-bold text-ink-deep">{title}</h3>
      </div>
      {description && (
        <p
          className={cn(
            'mb-4 ml-8 text-[12.5px] leading-relaxed text-charcoal-3',
            mobile === 'flat' && 'max-md:sr-only',
            mobile === 'compact' && 'max-md:ml-0 max-md:text-[13px]',
          )}
        >
          {description}
        </p>
      )}
      <div className={cn('ml-0', mobile ? 'md:ml-8' : 'sm:ml-8')}>{children}</div>
    </section>
  );
}
