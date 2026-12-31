'use client';

import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import type { NoticeVisibility } from '@duing/types';
import { cn } from '@/app/_lib/cn';
import { Search } from '@/components/duing/Icon';
import { VISIBILITY_LABEL } from '../_lib/visibilityLabels';

type Props = {
  visibility: NoticeVisibility | 'ALL';
  keyword: string;
  includeExpired: boolean;
  onVisibilityChange: (next: NoticeVisibility | 'ALL') => void;
  onKeywordChange: (next: string) => void;
  onKeywordSubmit: () => void;
  onIncludeExpiredChange: (next: boolean) => void;
};

const OPTIONS: (NoticeVisibility | 'ALL')[] = ['ALL', 'PUBLIC', 'OFFICERS_ALL', 'CLUB_SCOPED'];

function isVisibilityOption(value: string): value is NoticeVisibility | 'ALL' {
  return value === 'ALL' || value === 'PUBLIC' || value === 'OFFICERS_ALL' || value === 'CLUB_SCOPED';
}

export function AdminNoticesFilterBar({
  visibility, keyword, includeExpired,
  onVisibilityChange, onKeywordChange, onKeywordSubmit, onIncludeExpiredChange,
}: Props) {
  // 모바일(768px 미만)에서만 접는다 — 칸은 CSS 로만 감춰 데스크탑의 배치·입력은 그대로다.
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const visibilityId = useId();
  const expiredId = useId();
  const appliedFilterCount = Number(visibility !== 'ALL') + Number(includeExpired);

  return (
    <div className="flex flex-wrap items-center gap-3 max-md:gap-2">
      <select
        id={visibilityId}
        value={visibility}
        onChange={(event) => {
          const next = event.target.value;
          if (isVisibilityOption(next)) onVisibilityChange(next);
        }}
        className={cn(
          'px-3 py-1.5 rounded-md border border-field bg-paper text-[13px] max-md:min-h-11 max-md:w-full',
          !isFilterOpen && 'max-md:hidden',
        )}
      >
        {OPTIONS.map((opt) => (
          <option key={opt} value={opt}>
            {opt === 'ALL' ? '전체 범위' : VISIBILITY_LABEL[opt]}
          </option>
        ))}
      </select>

      <form
        onSubmit={(event) => { event.preventDefault(); onKeywordSubmit(); }}
        className="flex gap-2 max-md:relative max-md:order-first max-md:min-w-0 max-md:flex-1"
      >
        <input
          type="search"
          value={keyword}
          onChange={(event) => onKeywordChange(event.target.value)}
          placeholder="제목 검색"
          className="px-3 py-1.5 rounded-md border border-field bg-paper text-[13px] max-md:min-h-11 max-md:w-full max-md:pr-11"
        />
        <button
          type="submit"
          className="px-3 py-1.5 rounded-md bg-ink text-paper text-[13px] font-semibold max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:grid max-md:w-11 max-md:place-items-center max-md:bg-transparent max-md:p-0 max-md:text-ink"
        >
          <Search size={20} className="md:hidden" aria-hidden />
          <span className="max-md:sr-only">검색</span>
        </button>
      </form>

      <button
        type="button"
        aria-expanded={isFilterOpen}
        aria-controls={`${visibilityId} ${expiredId}`}
        onClick={() => setIsFilterOpen((isOpen) => !isOpen)}
        className="btn btn-secondary btn-sm order-first min-h-11 shrink-0 md:hidden"
      >
        <span>
          필터
          {appliedFilterCount > 0 && (
            <>
              {' '}
              <span className="tabular-nums text-coral-deep">{appliedFilterCount}</span>
              <span className="sr-only">개 적용됨</span>
            </>
          )}
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className={cn('motion-safe:transition-transform', isFilterOpen && 'rotate-180')}
        />
      </button>

      <label
        id={expiredId}
        className={cn(
          'inline-flex items-center gap-1.5 text-[13px] text-charcoal-2 max-md:min-h-11 max-md:w-full max-md:accent-ink',
          !isFilterOpen && 'max-md:hidden',
        )}
      >
        <input
          type="checkbox"
          checked={includeExpired}
          onChange={(event) => onIncludeExpiredChange(event.target.checked)}
        />
        만료 포함
      </label>
    </div>
  );
}
