'use client';

import { cn } from '@/app/_lib/cn';

/** 모바일(768px 미만)의 상태 알약 — 넘치면 화면 끝까지 가로로 미는 한 줄. 데스크탑 모양이 다른 필터도 이 값만 함께 쓴다. */
export const MOBILE_PILL_ROW_CLASS =
  'max-md:-mx-4 max-md:flex-nowrap max-md:gap-2 max-md:overflow-x-auto max-md:px-4 max-md:py-1 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden';
export const MOBILE_PILL_CLASS = 'max-md:min-h-11 max-md:shrink-0 max-md:px-4 max-md:text-[13px]';

type Props<TValue extends string> = {
  /** count 는 이름 옆에 붙는 건수 — 0 이면 그리지 않는다. */
  options: readonly { value: TValue; label: string; count?: number }[];
  value: TValue;
  onChange: (next: TValue) => void;
};

/** 처리 요청 목록의 상태 알약 — 모바일에서는 44px 흰 알약이고, 넘치면 화면 끝까지 가로로 민다. */
export function AdminStatusPills<TValue extends string>({ options, value, onChange }: Props<TValue>) {
  return (
    <div
      role="group"
      aria-label="상태"
      className={cn('mb-4 flex flex-wrap items-center gap-1 max-md:mb-3', MOBILE_PILL_ROW_CLASS)}
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'px-3 py-1.5 rounded-full text-[13px] font-semibold transition-colors',
            MOBILE_PILL_CLASS,
            value === option.value ? 'bg-ink text-paper' : 'text-charcoal-2 hover:bg-graysoft max-md:bg-paper',
          )}
        >
          {option.label}
          {option.count !== undefined && option.count > 0 && (
            <span className="ml-1.5 inline-flex min-w-[16px] items-center justify-center rounded-full bg-paper px-1.5 py-0.5 text-[11px] font-bold leading-none text-charcoal-2 ring-1 ring-line">
              {option.count}
            </span>
          )}
        </button>
      ))}
    </div>
  );
}
