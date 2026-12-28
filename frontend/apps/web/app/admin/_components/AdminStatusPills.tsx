'use client';

import { cn } from '@/app/_lib/cn';

type Props<TValue extends string> = {
  options: readonly { value: TValue; label: string }[];
  value: TValue;
  onChange: (next: TValue) => void;
};

/** 처리 요청 목록의 상태 알약 — 모바일에서는 44px 흰 알약이고, 넘치면 화면 끝까지 가로로 민다. */
export function AdminStatusPills<TValue extends string>({ options, value, onChange }: Props<TValue>) {
  return (
    <div
      role="group"
      aria-label="상태"
      className="mb-4 flex gap-1 max-md:-mx-4 max-md:mb-3 max-md:gap-2 max-md:overflow-x-auto max-md:px-4 max-md:py-1 max-md:[scrollbar-width:none] max-md:[&::-webkit-scrollbar]:hidden"
    >
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={cn(
            'px-3 py-1.5 rounded-full text-[13px] font-semibold transition-colors max-md:min-h-11 max-md:shrink-0 max-md:px-4',
            value === option.value ? 'bg-ink text-paper' : 'text-charcoal-2 hover:bg-graysoft max-md:bg-paper',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
