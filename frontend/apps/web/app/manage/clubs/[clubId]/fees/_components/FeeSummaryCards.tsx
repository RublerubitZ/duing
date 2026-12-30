'use client';

import type { ReactNode, RefObject } from 'react';

import { useClubFeeSummaryQuery } from '@duing/hooks';
import { todayKstDateString } from '@duing/hooks/datetime';

import { ListLoadError } from '@/app/_components/ListLoadError';
import { cn } from '@/app/_lib/cn';
import { feeStatusLabel, formatWon } from '@/app/_lib/feeLabels';
import { dayBeforeSemester } from '@/app/_lib/semesterPeriod';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { LoadingGate } from '@/components/loading/LoadingGate';

import { billViewParams, type BillView } from '../_lib/billView';

type FeeSummaryCardsProps = {
  clubId: number;
  // 회차 지정 시 해당 회차로 집계를 한정한다. 미지정이면 동아리 전체 집계.
  billingPeriod?: string;
  /** 이번 학기면 학기 시작일부터만 집계한다. 이전 학기 미납 보기는 카드를 그리지 않는다. */
  view?: Exclude<BillView, 'PAST_UNPAID'>;
  /** KST yyyy-MM-dd. */
  today?: string;
  /** 청구가 0건일 때 안내 안에 둘 버튼. */
  emptyAction?: ReactNode;
  /** 다시 시도가 성공하면 포커스를 받을 화면 제목. */
  headingRef?: RefObject<HTMLHeadingElement | null>;
};

export function FeeSummaryCards({
  clubId,
  billingPeriod,
  view = 'ALL',
  today = todayKstDateString(new Date()),
  emptyAction,
  headingRef,
}: FeeSummaryCardsProps) {
  const summaryQuery = useClubFeeSummaryQuery(clubId, {
    ...billViewParams(view, today),
    ...(billingPeriod ? { billingPeriod } : {}),
  });
  const summary = summaryQuery.data;
  const loadFailure = useLoadFailure(summaryQuery, headingRef);

  if (loadFailure.isShown) {
    return <ListLoadError message="수납 현황을 불러오지 못했어요." onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} />;
  }

  if (!summary) {
    return <LoadingGate label="수납 현황 불러오는 중" className="min-h-0 py-8" />;
  }

  // 발행된 청구가 0건이면 0% 같은 오해 소지가 있는 수치 대신 빈 상태를 노출한다.
  if (summary.billCount === 0) {
    return (
      <div className="rounded-xl border border-dashed border-line px-6 py-8 text-center">
        {view === 'SEMESTER' ? <EmptySemesterMessage clubId={clubId} today={today} /> : <NeverIssuedMessage />}
        {emptyAction && <div className="mt-4">{emptyAction}</div>}
      </div>
    );
  }

  const hasOutstanding = summary.outstanding > 0;
  const hasOverdue = summary.overdueCount > 0;

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-line px-4 py-3 max-md:rounded-lg max-md:border-transparent max-md:bg-card">
          <p className="text-xs font-semibold text-charcoal-3">수납률</p>
          <p className="mt-1 text-2xl font-bold text-ink max-md:text-xl">{summary.collectionRate}%</p>
          <p className="mt-1 text-xs text-charcoal-3">
            총 {formatWon(summary.totalPaid)} / {formatWon(summary.totalBilled)}
          </p>
        </div>

        <div className="rounded-xl border border-line px-4 py-3 max-md:rounded-lg max-md:border-transparent max-md:bg-card">
          <p className="text-xs font-semibold text-charcoal-3">미수금</p>
          <p
            className={cn(
              'mt-1 text-2xl font-bold max-md:text-xl',
              hasOutstanding ? 'text-coral-deep' : 'text-ink',
            )}
          >
            {formatWon(summary.outstanding)}
          </p>
        </div>

        <div className="rounded-xl border border-line px-4 py-3 max-md:rounded-lg max-md:border-transparent max-md:bg-card max-sm:col-span-2">
          <p className="text-xs font-semibold text-charcoal-3">총 청구액</p>
          <p className="mt-1 text-2xl font-bold text-ink max-md:text-xl">{formatWon(summary.totalBilled)}</p>
          <p className="mt-1 text-xs text-charcoal-3">청구 {summary.billCount}건</p>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-1.5">
        <StatusBadge
          label={feeStatusLabel('PENDING')}
          count={summary.pendingCount}
          className="bg-warm/15 text-charcoal"
        />
        <StatusBadge
          label={feeStatusLabel('PARTIAL_PAID')}
          count={summary.partialPaidCount}
          className="bg-warm/15 text-charcoal"
        />
        <StatusBadge
          label={feeStatusLabel('OVERDUE')}
          count={summary.overdueCount}
          className={hasOverdue ? 'bg-coral/10 text-coral-deep' : 'bg-graysoft text-charcoal-3'}
        />
        <StatusBadge
          label={feeStatusLabel('PAID')}
          count={summary.paidCount}
          className="bg-sage/20 text-sage-deep"
        />
      </div>
    </div>
  );
}

function NeverIssuedMessage() {
  return (
    <>
      <p className="text-sm text-charcoal-2">아직 발행된 청구가 없어요.</p>
      <p className="mt-1 text-xs text-charcoal-3">
        청구를 발행하면 수납 현황이 여기에 표시됩니다.
      </p>
    </>
  );
}

function EmptySemesterMessage({ clubId, today }: { clubId: number; today: string }) {
  // 이전 학기 미납 줄과 같은 쿼리다. 받는 중이거나 실패했으면 이전 기록이 있는지 말하지 않는다.
  const pastSummaryQuery = useClubFeeSummaryQuery(clubId, { to: dayBeforeSemester(today) });
  const pastBillCount = pastSummaryQuery.isSuccess ? pastSummaryQuery.data.billCount : undefined;
  if (pastBillCount === 0) return <NeverIssuedMessage />;
  return (
    <>
      <p className="text-sm text-charcoal-2">이번 학기에 시작한 청구가 아직 없어요.</p>
      {pastBillCount !== undefined && (
        <p className="mt-1 text-xs text-charcoal-3">지난 학기 기록은 전체 기간에 그대로 있어요.</p>
      )}
    </>
  );
}

type StatusBadgeProps = {
  label: string;
  count: number;
  className: string;
};

function StatusBadge({ label, count, className }: StatusBadgeProps) {
  return (
    <span
      className={cn(
        'rounded-full px-2.5 py-1 text-[11px] font-medium',
        className,
      )}
    >
      {label} {count}
    </span>
  );
}
