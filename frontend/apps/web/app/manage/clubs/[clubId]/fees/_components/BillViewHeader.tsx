'use client';

import { useId, type ReactNode } from 'react';

import { useClubFeeSummaryQuery } from '@duing/hooks';

import { formatWon } from '@/app/_lib/feeLabels';
import { currentSemesterPeriod, dayBeforeSemester } from '@/app/_lib/semesterPeriod';

import type { BillView } from '../_lib/billView';

type BillViewProps = {
  clubId: number;
  /** KST yyyy-MM-dd — 목록·요약과 같은 값을 받아야 학기 경계에서 어긋나지 않는다. */
  today: string;
  onViewChange: (view: BillView) => void;
};

// 폰에서는 누르는 폭도 44 로 넓힌다 — 넓어진 만큼은 글자 왼쪽에 둬 글자가 오른쪽 끝 선에 그대로 맞는다.
export const viewButtonCls =
  'min-h-8 shrink-0 whitespace-nowrap rounded-md text-[13px] font-semibold text-ink underline decoration-sage underline-offset-4 outline-none focus-visible:ring-2 focus-visible:ring-ink max-md:min-h-11 max-md:min-w-11 max-md:text-right';

type ViewHeaderRowProps = { name?: string; detail?: ReactNode; children: ReactNode };

/** 보기 이름과 전환 버튼 한 줄 — 청구·장부 탭이 같이 쓴다. 이름이 없으면 버튼만 오른쪽에 둔다. */
export function ViewHeaderRow({ name, detail, children }: ViewHeaderRowProps) {
  return (
    <div className="flex items-center justify-between gap-3">
      {name && (
        <p className="flex min-w-0 flex-wrap items-baseline gap-x-2 break-keep text-[13px] tabular-nums text-charcoal-3">
          <strong className="text-[15px] font-bold text-ink-deep max-md:text-base">{name}</strong> {detail}
        </p>
      )}
      <div className="ml-auto flex shrink-0 gap-4">{children}</div>
    </div>
  );
}

/** 보기 이름과 보기 전환 버튼. */
export function BillViewHeader({ clubId, today, view, onViewChange }: BillViewProps & { view: BillView }) {
  return (
    <ViewHeaderRow
      name={view === 'SEMESTER' ? '이번 학기' : view === 'ALL' ? '전체 기간' : '이전 학기 미납'}
      detail={
        view === 'SEMESTER' ? <SemesterSpan today={today} /> : view === 'PAST_UNPAID' && <PastUnpaidTotal clubId={clubId} today={today} />
      }
    >
      <button type="button" onClick={() => onViewChange(view === 'SEMESTER' ? 'ALL' : 'SEMESTER')} className={viewButtonCls}>
        {view === 'SEMESTER' ? '전체 기간 보기' : '이번 학기로'}
      </button>
    </ViewHeaderRow>
  );
}

/** "2026학년도 2학기 · 2026.09.01부터". */
export function SemesterSpan({ today }: { today: string }) {
  const { label, from } = currentSemesterPeriod(today);
  return <span>{`${label} · ${from.replaceAll('-', '.')}부터`}</span>;
}

/** 이번 학기 보기의 이전 학기 미납 한 줄 — 있을 때만. 받는 중이거나 실패했으면 그리지 않는다. */
export function PastUnpaidLine({ clubId, today, onViewChange }: BillViewProps) {
  const lineId = useId();
  const pastUnpaid = usePastUnpaid(clubId, today);
  if (pastUnpaid === null) return null;
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-line px-4 py-2 max-md:gap-0 max-md:border-transparent max-md:bg-card max-md:py-1">
      <p id={lineId} className="min-w-0 break-keep text-sm text-charcoal-2">
        이전 학기 미납 <strong className="font-bold tabular-nums text-coral-deep">{pastUnpaid}</strong>
      </p>
      <button type="button" aria-describedby={lineId} onClick={() => onViewChange('PAST_UNPAID')} className={viewButtonCls}>
        보기
      </button>
    </div>
  );
}

function PastUnpaidTotal({ clubId, today }: { clubId: number; today: string }) {
  return <span>{usePastUnpaid(clubId, today)}</span>;
}

/** "N건 · 금액 남음". 모르거나 0건이면 null — 재조회가 실패해도 옛 값은 남으므로 성공했을 때만 말한다. */
function usePastUnpaid(clubId: number, today: string): string | null {
  const summaryQuery = useClubFeeSummaryQuery(clubId, { to: dayBeforeSemester(today) });
  if (!summaryQuery.isSuccess) return null;
  const { pendingCount, partialPaidCount, overdueCount, outstanding } = summaryQuery.data;
  const unpaidCount = pendingCount + partialPaidCount + overdueCount;
  return unpaidCount > 0 ? `${unpaidCount}건 · ${formatWon(outstanding)} 남음` : null;
}
