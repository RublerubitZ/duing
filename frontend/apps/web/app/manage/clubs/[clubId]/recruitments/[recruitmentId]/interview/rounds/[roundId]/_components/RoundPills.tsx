'use client';

import { cn } from '@/app/_lib/cn';

type Props<TValue extends string> = {
  label: string;
  options: readonly { value: TValue; label: string }[];
  value: TValue;
  onChange: (next: TValue) => void;
};

/** 라운드 상세의 모바일 알약 — 넘치면 화면 끝까지 가로로 미는 한 줄. */
export function RoundPills<TValue extends string>({ label, options, value, onChange }: Props<TValue>) {
  return (
    <div
      role="group"
      aria-label={label}
      className="-mx-4 flex gap-2 overflow-x-auto px-4 py-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'min-h-11 shrink-0 rounded-full px-4 text-[13px] font-semibold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink forced-colors:border',
            value === option.value ? 'bg-ink text-paper forced-colors:underline' : 'bg-paper text-charcoal-2 hover:bg-graysoft',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
