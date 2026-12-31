'use client';

import { useId, useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { useGlobalEventCategoryStatsQuery } from '@duing/hooks';
import type { GlobalEventCategory, GlobalEventCategoryStats } from '@duing/types';
import { cn } from '@/app/_lib/cn';
import { LoadingGate } from '@/components/loading/LoadingGate';
import {
  GLOBAL_EVENT_CATEGORY_LABEL,
  GLOBAL_EVENT_CATEGORY_ORDER,
} from '../_lib/categoryLabels';

const OTHER_WARN_THRESHOLD = 0.15;
const NORMAL_BAR_COLOR = 'var(--sage)';
const WARN_BAR_COLOR = 'var(--coral)';

export function AdminGlobalEventCategoryStats() {
  const statsQuery = useGlobalEventCategoryStatsQuery();
  // 모바일(768px 미만)에서만 접은 채로 시작한다 — 데스크탑에는 접는 줄이 없고 늘 펼쳐 보인다.
  const [isOpen, setIsOpen] = useState(false);
  const panelId = useId();
  const summary = statsQuery.data && summarize(statsQuery.data);

  return (
    <div className="max-md:rounded-lg max-md:bg-paper max-md:forced-colors:border">
      <button
        type="button"
        aria-expanded={isOpen}
        aria-controls={panelId}
        onClick={() => setIsOpen((wasOpen) => !wasOpen)}
        className="flex min-h-11 w-full items-center gap-3 px-4 py-3 text-left md:hidden"
      >
        <span className="shrink-0 text-[13.5px] font-semibold text-ink">카테고리 분포</span>
        <span className="min-w-0 flex-1 break-keep text-right text-xs text-charcoal-2">
          {statsQuery.isError && <span className="text-coral-deep">불러오지 못했어요</span>}
          {!statsQuery.isError && summary && (
            <>
              총 {summary.total}건
              {summary.otherIsAbove && <span className="text-coral-deep"> · 기타 비율 높음</span>}
            </>
          )}
        </span>
        <ChevronDown
          size={16}
          aria-hidden
          className={cn('shrink-0 text-charcoal-3 motion-safe:transition-transform', isOpen && 'rotate-180')}
        />
      </button>
      <div id={panelId} className={cn(!isOpen && 'max-md:hidden')}>
        <CategoryDistribution statsQuery={statsQuery} />
      </div>
    </div>
  );
}

function CategoryDistribution({ statsQuery }: { statsQuery: ReturnType<typeof useGlobalEventCategoryStatsQuery> }) {
  if (statsQuery.isLoading) {
    return (
      <div className="rounded-lg bg-paper p-5 forced-colors:border max-md:forced-colors:border-0">
        <LoadingGate className="min-h-0 py-6" label="카테고리 분포 불러오는 중" />
      </div>
    );
  }
  if (statsQuery.isError || !statsQuery.data) {
    return (
      <div className="rounded-lg bg-paper p-5 forced-colors:border max-md:px-4 max-md:pb-4 max-md:pt-1 max-md:forced-colors:border-0 text-[13px] text-coral-deep flex items-center justify-between">
        <span>분포를 불러오지 못했습니다.</span>
        <button
          type="button"
          onClick={() => statsQuery.refetch()}
          className="px-3 py-1 rounded-md border border-line text-charcoal-2 max-md:min-h-11"
        >
          다시 시도
        </button>
      </div>
    );
  }

  const distribution = statsQuery.data;
  const { total, otherRatio, otherIsAbove } = summarize(distribution);

  return (
    <div className="rounded-lg bg-paper p-5 forced-colors:border max-md:px-4 max-md:pb-4 max-md:pt-1 max-md:forced-colors:border-0">
      <div className="flex items-center justify-between mb-3 max-md:hidden">
        <h2 className="text-[14px] font-bold text-ink">카테고리 분포</h2>
        <span className="text-[12px] text-charcoal-3">총 {total}건</span>
      </div>
      <ul className="space-y-2">
        {GLOBAL_EVENT_CATEGORY_ORDER.map((categoryValue) => {
          const count = distribution[categoryValue] ?? 0;
          const ratio = total === 0 ? 0 : count / total;
          const widthPercent = Math.max(2, Math.round(ratio * 100));
          const color = pickBarColor(categoryValue, otherIsAbove);
          return (
            <li key={categoryValue} className="flex items-center gap-3">
              <span className="w-[140px] text-[12.5px] text-charcoal-2 max-md:w-[104px] max-md:break-keep">
                {GLOBAL_EVENT_CATEGORY_LABEL[categoryValue]}
              </span>
              <div className="flex-1 h-3 rounded-full bg-cream-2 overflow-hidden">
                <div
                  className="h-full rounded-full"
                  style={{ width: `${widthPercent}%`, background: color }}
                />
              </div>
              <span className="w-[60px] text-right max-md:w-9 max-md:whitespace-nowrap text-[12.5px] tabular-nums text-charcoal-2">
                {count}건
              </span>
            </li>
          );
        })}
      </ul>
      {otherIsAbove && (
        <p className="mt-3 text-[12px] text-coral-deep">
          OTHER 비율이 {Math.round(otherRatio * 100)}% 입니다 — 적합한 카테고리 추가 검토가 필요합니다.
        </p>
      )}
    </div>
  );
}

function summarize(distribution: GlobalEventCategoryStats) {
  const total = GLOBAL_EVENT_CATEGORY_ORDER.reduce(
    (sum, categoryValue) => sum + (distribution[categoryValue] ?? 0),
    0,
  );
  const otherRatio = total === 0 ? 0 : (distribution.OTHER ?? 0) / total;
  return { total, otherRatio, otherIsAbove: otherRatio >= OTHER_WARN_THRESHOLD };
}

function pickBarColor(categoryValue: GlobalEventCategory, otherIsAbove: boolean): string {
  if (categoryValue === 'OTHER' && otherIsAbove) return WARN_BAR_COLOR;
  return NORMAL_BAR_COLOR;
}
