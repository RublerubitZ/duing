'use client';

import type { GlobalEventCategory } from '@duing/types';
import { Search } from '@/components/duing/Icon';
import {
  GLOBAL_EVENT_CATEGORY_LABEL,
  GLOBAL_EVENT_CATEGORY_ORDER,
  isGlobalEventCategory,
} from '../_lib/categoryLabels';

type Props = {
  category: GlobalEventCategory | 'ALL';
  keyword: string;
  onCategoryChange: (next: GlobalEventCategory | 'ALL') => void;
  onKeywordChange: (next: string) => void;
  onKeywordSubmit: () => void;
};

export function AdminGlobalEventFilterBar({
  category,
  keyword,
  onCategoryChange,
  onKeywordChange,
  onKeywordSubmit,
}: Props) {
  return (
    <div className="flex flex-wrap items-center gap-3 p-4 rounded-lg bg-paper forced-colors:border max-md:block max-md:bg-transparent max-md:p-0 max-md:forced-colors:border-0">
      <select
        value={category}
        onChange={(changeEvent) => {
          const next = changeEvent.target.value;
          if (next === 'ALL') onCategoryChange('ALL');
          else if (isGlobalEventCategory(next)) onCategoryChange(next);
        }}
        className="px-3 py-2 rounded-md border border-field text-[13px] max-md:mb-2 max-md:min-h-11 max-md:w-full max-md:bg-paper"
      >
        <option value="ALL">전체 카테고리</option>
        {GLOBAL_EVENT_CATEGORY_ORDER.map((categoryValue) => (
          <option key={categoryValue} value={categoryValue}>
            {GLOBAL_EVENT_CATEGORY_LABEL[categoryValue]}
          </option>
        ))}
      </select>

      <form
        onSubmit={(formEvent) => {
          formEvent.preventDefault();
          onKeywordSubmit();
        }}
        className="flex items-center gap-2 max-md:relative"
      >
        <input
          type="text"
          value={keyword}
          onChange={(changeEvent) => onKeywordChange(changeEvent.target.value)}
          placeholder="제목·설명 검색"
          className="px-3 py-2 rounded-md border border-field text-[13px] w-[220px] max-md:min-h-11 max-md:w-full max-md:bg-paper max-md:pr-11"
        />
        <button
          type="submit"
          className="px-3 py-2 rounded-md bg-ink text-paper text-[13px] max-md:absolute max-md:inset-y-0 max-md:right-0 max-md:grid max-md:w-11 max-md:place-items-center max-md:bg-transparent max-md:p-0 max-md:text-ink"
        >
          <Search size={20} className="md:hidden" aria-hidden />
          <span className="max-md:sr-only">검색</span>
        </button>
      </form>
    </div>
  );
}
