'use client';

import type { ReactNode } from 'react';
import type { SubmissionSummaryCounts } from '@duing/types';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

export type SummaryFilter = 'ALL' | 'APPROVED' | 'NEED' | 'SUBMITTED' | 'CONFIRMED';

type Props = {
  counts: SubmissionSummaryCounts;
  activeFilter: SummaryFilter;
  onSelectFilter: (filter: SummaryFilter) => void;
};

/** Summary 4카드(스펙 v2 §7.1) — 운영자가 월간 현황을 숫자로 먼저 파악. 클릭=필터 토글(재클릭 시 전체). 부제는 카드 사이 포함 관계(승인 ⊇ 미제출 ∪ 제출 대기)를 드러낸다(스펙 §2.2 B4). */
export function SubmissionSummaryCards({ counts, activeFilter, onSelectFilter }: Props) {
  const isBelowMd = useIsBelowMd();
  const cards: { filter: Exclude<SummaryFilter, 'ALL'>; label: ReactNode; value: number; sub: string }[] = [
    { filter: 'APPROVED', label: '승인 완료', value: counts.approvedCount, sub: '미제출 + 제출 대기(승인 상태)' },
    { filter: 'NEED', label: <>미제출 <span className="max-md:sr-only">예약</span></>, value: counts.awaitingCount, sub: '승인 완료 중 아직 목록에 없는 예약' },
    { filter: 'SUBMITTED', label: <>제출 대기 <span className="max-md:sr-only">예약</span></>, value: counts.submittedCount, sub: '목록에 담겨 학교 제출을 기다림' },
    { filter: 'CONFIRMED', label: <><span className="max-md:sr-only">학교</span> 등록 완료</>, value: counts.confirmedCount, sub: '학교 시스템 반영 확인(확정)' },
  ];
  const activeCard = cards.find((card) => card.filter === activeFilter);
  return (
    <div className="max-md:rounded-lg max-md:bg-paper max-md:p-1.5 max-md:forced-colors:border">
      <ul className="grid grid-cols-2 gap-3 max-md:grid-cols-4 max-md:gap-0 lg:grid-cols-4">
        {cards.map((card) => {
          const isActive = activeFilter === card.filter;
          return (
            <li key={card.filter}>
              {/* 목업 CandidateCards — 활성 카드는 ink-deep 채움 + sage 라벨. 모바일의 고른 칸은 옅은 바탕에 어두운 글자다. */}
              <button
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectFilter(isActive ? 'ALL' : card.filter)}
                className={`w-full rounded-[14px] border px-4 py-3.5 text-left motion-safe:transition-colors max-md:relative max-md:h-full max-md:border-0 max-md:px-0.5 max-md:py-2.5 max-md:text-center ${
                  isActive ? 'border-ink-deep bg-ink-deep max-md:bg-sage-mist' : 'border-line bg-paper hover:border-sage'
                }`}
              >
                <p className={`text-xs font-semibold ${isActive ? 'text-sage max-md:text-ink' : 'text-charcoal-3'}`}>
                  {card.label}
                </p>
                <p
                  className={`mt-1.5 text-[26px] font-bold leading-none tabular-nums max-md:text-[22px] ${
                    isActive ? 'text-paper max-md:text-ink-deep' : 'text-ink-deep'
                  }`}
                >
                  {card.value}
                </p>
                <p className={`mt-1.5 text-[11.5px] max-md:sr-only ${isActive ? 'text-paper/60' : 'text-charcoal-3'}`}>
                  {card.sub}
                </p>
              </button>
            </li>
          );
        })}
      </ul>
      {/* 모바일은 칸이 좁아 고른 칸의 보조 문구만 아래 한 줄로 보인다. 네 칸 모두 버튼 이름에는 남아 있어 다시 읽지 않는다. */}
      {isBelowMd && activeCard && (
        <p aria-hidden className="px-2 pb-1.5 pt-2.5 text-center text-xs text-charcoal-3">
          {activeCard.sub}
        </p>
      )}
    </div>
  );
}
