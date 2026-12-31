import type { ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '@/app/_lib/cn';

type FilterFoldButtonProps = {
  label: string;
  /** 접혀 있어도 걸린 조건이 있는지 보이게 하는 수 — 0 이면 적지 않는다. */
  appliedCount: number;
  isOpen: boolean;
  /** 접었다 펴는 칸의 id. */
  panelId: string;
  onToggle: () => void;
  className?: string;
};

/** 모바일(768px 미만)에서 조건 칸을 접었다 펴는 버튼. */
export function FilterFoldButton({ label, appliedCount, isOpen, panelId, onToggle, className }: FilterFoldButtonProps) {
  return (
    <button
      type="button"
      aria-expanded={isOpen}
      aria-controls={panelId}
      onClick={onToggle}
      className={cn('btn btn-secondary btn-sm min-h-11 shrink-0 md:hidden', className)}
    >
      <span>
        {label}
        {appliedCount > 0 && (
          <>
            {' '}
            <span className="tabular-nums text-coral-deep">{appliedCount}</span>
            <span className="sr-only">개 적용됨</span>
          </>
        )}
      </span>
      <ChevronDown size={16} aria-hidden className={cn('motion-safe:transition-transform', isOpen && 'rotate-180')} />
    </button>
  );
}

/** 조건 한 칸 — 모바일에서만 이름표를 붙인다. 데스크탑에서는 상자가 사라져 칸이 줄에 바로 놓인다. */
export function FilterField({ label, wide = false, children }: { label: string; wide?: boolean; children: ReactNode }) {
  return (
    <label className={cn('md:contents max-md:grid max-md:min-w-0 max-md:gap-1', wide && 'min-[390px]:max-md:col-span-2')}>
      <span className="text-xs font-semibold text-charcoal-2 md:hidden">{label}</span>
      {children}
    </label>
  );
}
