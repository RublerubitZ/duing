'use client';

import Link from 'next/link';
import { useCashbookSummaryQuery, useClubFeeSummaryQuery } from '@duing/hooks';
import { todayKstDateString } from '@duing/hooks/datetime';
import { cn } from '@/app/_lib/cn';
import { formatWon } from '@/app/_lib/feeLabels';
import { toRoute } from '@/app/_lib/route';
import { currentSemesterPeriod } from '@/app/_lib/semesterPeriod';
import { DashboardCard } from '@/components/dashboard/DashboardCard';

// 두 회비 요약은 회비 화면 청구 탭의 '이번 학기'·'전체 기간' 보기와 같은 키라 캐시를 나눠 쓰고, 그 화면의 동아리 단위 무효화도 닿는다.
const ALL_PERIOD = {};

export function FeeLedgerCard({ clubId }: { clubId: number }) {
  const semesterFeeQuery = useClubFeeSummaryQuery(clubId, { from: currentSemesterPeriod(todayKstDateString(new Date())).from });
  const allPeriodFeeQuery = useClubFeeSummaryQuery(clubId, ALL_PERIOD);
  const cashbookSummaryQuery = useCashbookSummaryQuery(clubId, ALL_PERIOD);
  const semesterFee = semesterFeeQuery.data;
  const allPeriodFee = allPeriodFeeQuery.data;
  const cashbookSummary = cashbookSummaryQuery.data;
  const hasIssuedBill = allPeriodFee !== undefined && allPeriodFee.billCount > 0;

  return (
    <DashboardCard
      title="회비 · 장부"
      isLoading={semesterFeeQuery.isLoading || allPeriodFeeQuery.isLoading || cashbookSummaryQuery.isLoading}
      isError={semesterFeeQuery.isError || allPeriodFeeQuery.isError || cashbookSummaryQuery.isError}
      isEmpty={!semesterFee && !allPeriodFee && !cashbookSummary}
      footer={
        <Link href={toRoute(`/manage/clubs/${clubId}/fees`)} className="inline-flex min-h-11 items-center text-xs font-medium text-ink hover:underline">
          회비 관리
        </Link>
      }
    >
      <div className="flex flex-col gap-3 text-sm">
        {semesterFee && semesterFee.billCount > 0 ? (
          <div>
            <p className="flex items-baseline justify-between">
              <span className="text-charcoal-2">이번 학기 수납률</span>
              <span className="text-xl font-bold tabular-nums text-ink">{semesterFee.collectionRate}%</span>
            </p>
            <div aria-hidden="true" className="mt-1.5 h-2 rounded-full bg-sage-mist">
              {/* collectionRate 는 금액 기준(납부액 ÷ 청구액, 서버 소수 1자리) — 막대 폭만 0~100 으로 자른다. */}
              <div
                data-testid="fee-rate-bar"
                className="h-full rounded-full bg-ink"
                style={{ width: `${Math.min(100, Math.max(0, semesterFee.collectionRate))}%` }}
              />
            </div>
            <p className="mt-1 text-xs tabular-nums text-charcoal-3">
              이번 학기 총 {formatWon(semesterFee.totalPaid)} / {formatWon(semesterFee.totalBilled)}
            </p>
          </div>
        ) : allPeriodFee?.billCount === 0 ? (
          <p className="rounded-md bg-graysoft py-4 text-center text-charcoal-2">아직 발행된 청구가 없어요.</p>
        ) : semesterFee ? (
          <p className="rounded-md bg-graysoft py-4 text-center text-charcoal-2">이번 학기 청구가 아직 없어요.</p>
        ) : null}
        {hasIssuedBill || cashbookSummary ? (
          <div className="border-t border-line pt-3 first:border-t-0 first:pt-0">
            <p className="mb-2 text-xs text-charcoal-3">전체 기간 합계</p>
            <dl className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 text-[13px]">
              {hasIssuedBill ? (
                <>
                  <dt className="text-charcoal-2">연체</dt>
                  <dd className={cn('text-right font-semibold tabular-nums', allPeriodFee.overdueCount > 0 ? 'text-coral-deep' : 'text-ink')}>
                    {allPeriodFee.overdueCount}건
                  </dd>
                  <dt className="text-charcoal-2">기한 전 미납</dt>
                  <dd className="text-right font-semibold tabular-nums">{allPeriodFee.pendingCount + allPeriodFee.partialPaidCount}건</dd>
                  <dt className="text-charcoal-2">미납액</dt>
                  <dd className="text-right font-semibold tabular-nums">{formatWon(allPeriodFee.outstanding)}</dd>
                </>
              ) : null}
              {cashbookSummary ? (
                <>
                  <dt className="text-charcoal-2">장부 잔액</dt>
                  <dd className="text-right font-semibold tabular-nums">{formatWon(cashbookSummary.bookBalance)}</dd>
                </>
              ) : null}
            </dl>
          </div>
        ) : null}
      </div>
    </DashboardCard>
  );
}
