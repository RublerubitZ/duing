'use client';

import type { ReactNode } from 'react';
import type { AdminFacilityBookingCounts } from '@duing/types';
import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import { conflictCardCount } from '../_lib/adminBookingDisplay';

export type AdminQueueTab = 'PENDING' | 'APPROVED' | 'CONFLICT_ATTENTION' | 'CONFIRMED' | 'ALL';

type Props = {
  counts: AdminFacilityBookingCounts;
  activeTab: AdminQueueTab;
  onSelectTab: (tab: AdminQueueTab) => void;
};

export function BookingSummaryCards({ counts, activeTab, onSelectTab }: Props) {
  const isBelowMd = useIsBelowMd();
  const conflictTotal = conflictCardCount(counts);
  const cards: { tab: AdminQueueTab; label: ReactNode; value: number; sub: string; warn: boolean }[] = [
    {
      tab: 'PENDING', label: '승인 대기', value: counts.pendingCount,
      sub: `오늘 접수 ${counts.todaySubmittedCount}건 · 최장 ${counts.oldestPendingWaitingDays}일 대기`,
      warn: false,
    },
    {
      tab: 'APPROVED', label: <><span className="max-md:sr-only">학교</span> 반영 대기</>, value: counts.approvedWaitingCount,
      sub: `최장 D+${counts.oldestApprovedWaitingDays}`,
      warn: counts.oldestApprovedWaitingDays >= 7,
    },
    {
      tab: 'CONFLICT_ATTENTION', label: '충돌·의심', value: conflictTotal,
      sub: `충돌 ${counts.conflictCount} · 의심 ${counts.conflictSuspectedCount}`,
      warn: conflictTotal > 0,
    },
    { tab: 'CONFIRMED', label: '이달 확정', value: counts.confirmedThisMonthCount, sub: '자동+수동 확정', warn: false },
  ];
  const activeCard = cards.find((card) => card.tab === activeTab);
  return (
    <div className="max-md:rounded-lg max-md:bg-paper max-md:p-1.5 max-md:forced-colors:border">
      <ul className="grid grid-cols-2 gap-3 max-md:grid-cols-4 max-md:gap-0 lg:grid-cols-4">
        {cards.map((card) => {
          const isActive = activeTab === card.tab;
          // 경고 수치·보조 문구는 바탕별로 — ink-deep 위는 옅은 coral(4.55), paper 위는 coral-deep(옅은 coral 은 3.12 미달).
          // 모바일의 고른 칸은 옅은 바탕이라 모두 어두운 글자로 되돌린다.
          const warnTextClass = isActive ? 'text-coral max-md:text-coral-deep' : 'text-coral-deep';
          return (
            <li key={card.tab}>
              {/* 목업 CKpis/CandidateCards — 활성 카드는 ink-deep 채움 + sage 라벨. */}
              <button
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectTab(card.tab)}
                className={`w-full rounded-[14px] border px-4 py-3.5 text-left motion-safe:transition-colors max-md:relative max-md:h-full max-md:border-0 max-md:px-0.5 max-md:py-2.5 max-md:text-center ${
                  isActive
                    ? 'border-ink-deep bg-ink-deep max-md:bg-sage-mist'
                    : 'border-line bg-paper hover:border-sage'
                }`}
              >
                <p className={`text-xs font-semibold ${isActive ? 'text-sage max-md:text-ink' : 'text-charcoal-3'}`}>{card.label}</p>
                <p
                  className={`mt-1.5 text-[26px] font-bold leading-none tabular-nums max-md:text-[22px] ${
                    card.warn ? warnTextClass : isActive ? 'text-paper max-md:text-ink-deep' : 'text-ink-deep'
                  }`}
                >
                  {card.value}
                </p>
                <p
                  className={`mt-1.5 text-[11.5px] max-md:sr-only ${
                    card.warn ? warnTextClass : isActive ? 'text-paper/60' : 'text-charcoal-3'
                  }`}
                >
                  {card.sub}
                </p>
              </button>
            </li>
          );
        })}
      </ul>
      {/* 모바일은 칸이 좁아 고른 칸의 보조 문구만 아래 한 줄로 보인다. 네 칸 모두 버튼 이름에는 남아 있어 다시 읽지 않는다. */}
      {isBelowMd && activeCard && (
        <p
          aria-hidden
          className={cn('px-2 pb-1.5 pt-2.5 text-center text-xs', activeCard.warn ? 'text-coral-deep' : 'text-charcoal-3')}
        >
          {activeCard.sub}
        </p>
      )}
    </div>
  );
}
