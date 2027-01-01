import type { ReactNode } from 'react';

import type { AdminFeeDashboard } from '@duing/types';

import { cn } from '@/app/_lib/cn';

import { formatFeeAmount } from '../_lib/feeAuditLabels';

/** 모바일 회비 카드의 첫머리 — 미수금을 가장 크게 적고 수납률을 막대로 보인다. 목록과 상세가 함께 쓴다. */
export function FeeOutstandingFigure({
  outstanding,
  collectionRate,
}: {
  outstanding: number;
  collectionRate: number;
}) {
  return (
    <>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <strong
          className={cn(
            'text-[22px] font-bold leading-snug tabular-nums',
            outstanding > 0 ? 'text-coral-deep' : 'text-ink-deep',
          )}
        >
          {formatFeeAmount(outstanding)}원
        </strong>{' '}
        <span className="text-[13px] text-charcoal-2">미수금</span>
      </p>
      <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-graysoft">
        <div className="h-full rounded-full bg-sage" style={{ width: `${collectionRate}%` }} />
      </div>
    </>
  );
}

/** 모바일 회비 카드의 전체 기간 미수금 줄. 고른 기간이 전체이거나 서버가 주지 않으면(undefined) 그리지 않는다. */
export function FeeAllTimeOutstandingLine({ amount }: { amount: number | undefined }) {
  if (amount === undefined) return null;
  return (
    <p className="mt-2.5 border-t border-line pt-2.5">
      전체 기간 미수금 <b className="font-semibold text-ink-deep">{formatFeeAmount(amount)}원</b>
    </p>
  );
}

/** 모바일(768px 미만) 회비 전체 현황 — 데스크탑의 숫자 여섯 칸을 카드 하나로 모은다. children 은 빈 학기 안내와 오늘 변경 줄. */
export function FeeOverviewCard({
  dashboard,
  allTimeOutstanding,
  children,
}: {
  dashboard: AdminFeeDashboard;
  allTimeOutstanding: number | undefined;
  children: ReactNode;
}) {
  // 배포 전환기 응답에는 두 필드가 없을 수 있다(FeeDashboardStrip 의 숫자 칸과 같은 가드).
  const collectionRate = dashboard.collectionRate ?? 0;
  const openOpinionCount = dashboard.openOpinionCount ?? 0;

  return (
    <section
      aria-label="회비 전체 현황"
      className="card mb-3 p-4 text-[13px] tabular-nums text-charcoal-2"
    >
      <p>조회 전용</p>
      <FeeOutstandingFigure outstanding={dashboard.totalOutstanding} collectionRate={collectionRate} />
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3">
        <span>수납 {formatFeeAmount(dashboard.totalPaid)}원</span>{' '}
        <span>청구 {formatFeeAmount(dashboard.totalBilled)}원</span>
      </p>
      <p className="mt-1.5 flex flex-wrap gap-x-4">
        <span>
          수납률 <b className="font-semibold text-ink-deep">{collectionRate}%</b>
        </span>{' '}
        <span>
          사용{' '}
          <b className="font-semibold text-ink-deep">
            {dashboard.feeUsingClubCount.toLocaleString('ko-KR')}/{dashboard.clubCount.toLocaleString('ko-KR')}
          </b>
        </span>{' '}
        <span>
          진행 중 의견{' '}
          <b className={cn('font-semibold', openOpinionCount > 0 ? 'text-coral-deep' : 'text-ink-deep')}>
            {openOpinionCount.toLocaleString('ko-KR')}건
          </b>
        </span>
      </p>
      <FeeAllTimeOutstandingLine amount={allTimeOutstanding} />
      {children}
    </section>
  );
}
