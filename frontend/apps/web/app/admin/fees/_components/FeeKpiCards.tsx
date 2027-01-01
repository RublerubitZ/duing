'use client';

import type { ReactNode } from 'react';

import type { AdminFeeClubDetail, AdminFeePeriodParams } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

import { formatFeeAmount } from '../_lib/feeAuditLabels';
import { isAllPeriod, type FeePeriodPreset } from '../_lib/feePeriod';
import { FeeAllTimeOutstandingLine, FeeOutstandingFigure } from './FeeOverviewCard';

/**
 * 동아리 회비 현황 KPI(스펙 §8.3). 헤더 기간 셀렉터가 고른 구간의 집계라 탭을 옮겨도 같은 숫자를 본다.
 *
 * <p>청구 건수는 취소 청구를 포함하고 금액(총 수납·미수금)은 취소 청구를 빼므로 건수와 금액의 모수가 다르다 —
 * 완납+미납+연체+취소가 청구 건수와 맞아떨어지는지로 검산하지 않게 건수 카드끼리 붙여 둔다.
 */
export function FeeKpiCards({
  detail,
  preset,
  period,
}: {
  detail: AdminFeeClubDetail;
  preset: FeePeriodPreset;
  period: AdminFeePeriodParams;
}) {
  const isBelowMd = useIsBelowMd();
  // 구간이 없으면 미수금 자체가 전체 기간이라 같은 금액을 두 번 적지 않는다. 옛 서버는 이 값을 주지 않는다.
  const allTimeOutstanding = isAllPeriod(period) ? undefined : detail.totalOutstandingAllTime;
  // 학기 초의 0건·0% 가 하나도 못 걷은 것으로 읽히지 않게 한다. 금액은 취소 청구를 빼므로 화면에 적힌 건수로 본다.
  const emptySemesterNote = preset === 'SEMESTER' && detail.billCount === 0 && (
    <p className="mt-2.5 text-[12.5px] text-charcoal-2">이번 학기에 시작한 청구가 아직 없어요.</p>
  );
  if (isBelowMd) {
    return (
      <FeeKpiSummaryCard detail={detail} allTimeOutstanding={allTimeOutstanding}>
        {emptySemesterNote}
      </FeeKpiSummaryCard>
    );
  }

  return (
    <div className="mb-5">
      <ul
        aria-label="동아리 회비 현황"
        className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
      >
        <Kpi label="총 회원" value={`${count(detail.memberCount)}명`} />
        <Kpi label="활성 정책" value={`${count(detail.activePolicyCount)}개`} />
        <Kpi label="청구 건수" value={`${count(detail.billCount)}건`} />
        <Kpi label="완납" value={`${count(detail.paidCount)}건`} />
        <Kpi label="미납" value={`${count(detail.unpaidCount)}건`} warn={detail.unpaidCount > 0} />
        {/* 연체는 저장된 상태가 아니라 마감일에서 파생된다 — 근거를 적어 두지 않으면 청구 표의 상태 배지와
            어긋나 보인다(연체 전이 배치가 늦으면 status 는 아직 PENDING 이다). */}
        <Kpi
          label="연체"
          value={`${count(detail.overdueCount)}건`}
          caption="마감일 기준 산출"
          warn={detail.overdueCount > 0}
        />
        <Kpi label="취소" value={`${count(detail.cancelledCount)}건`} />
        <Kpi label="총 수납" value={`${formatFeeAmount(detail.totalPaid ?? 0)}원`} />
        <Kpi
          label="미수금"
          value={`${formatFeeAmount(detail.outstanding ?? 0)}원`}
          caption={
            allTimeOutstanding === undefined
              ? undefined
              : `전체 기간 ${formatFeeAmount(allTimeOutstanding)}원`
          }
          warn={(detail.outstanding ?? 0) > 0}
        />
        <Kpi label="수납률" value={`${detail.collectionRate ?? 0}%`} />
      </ul>
      {emptySemesterNote}
    </div>
  );
}

/** 모바일(768px 미만) — 숫자 열 칸을 카드 하나로 모은다. 건수끼리 붙여 두는 까닭은 위와 같다. */
function FeeKpiSummaryCard({
  detail,
  allTimeOutstanding,
  children,
}: {
  detail: AdminFeeClubDetail;
  allTimeOutstanding: number | undefined;
  /** 빈 학기 안내. */
  children: ReactNode;
}) {
  const collectionRate = detail.collectionRate ?? 0;
  const billCounts = [
    { label: '완납', value: detail.paidCount, warn: false },
    { label: '미납', value: detail.unpaidCount, warn: detail.unpaidCount > 0 },
    { label: '연체', value: detail.overdueCount, warn: detail.overdueCount > 0 },
    { label: '취소', value: detail.cancelledCount, warn: false },
  ];

  return (
    <section
      aria-label="동아리 회비 현황"
      className="card mb-3 p-4 text-[13px] tabular-nums text-charcoal-2"
    >
      <FeeOutstandingFigure outstanding={detail.outstanding ?? 0} collectionRate={collectionRate} />
      <p className="mt-1.5 flex flex-wrap justify-between gap-x-3">
        <span>
          수납 {formatFeeAmount(detail.totalPaid ?? 0)}원 · 수납률 {collectionRate}%
        </span>{' '}
        <span>청구 {count(detail.billCount)}건</span>
      </p>
      <dl className="mt-3 grid grid-cols-4 gap-2">
        {billCounts.map(({ label, value, warn }) => (
          <div key={label}>
            <dt className="text-xs text-charcoal-3">{label}</dt>
            <dd
              className={cn(
                'text-[17px] font-bold leading-snug',
                warn ? 'text-coral-deep' : 'text-ink-deep',
              )}
            >
              {count(value)}건
            </dd>
          </div>
        ))}
      </dl>
      <p className="mt-3 break-keep text-xs text-charcoal-3">
        연체는 마감일 기준 · 회원 {count(detail.memberCount)}명 · 활성 정책 {count(detail.activePolicyCount)}개
      </p>
      <FeeAllTimeOutstandingLine amount={allTimeOutstanding} />
      {children}
    </section>
  );
}

/** 배포 전환기에 서버가 아직 안 내려주는 집계가 있어도 "NaN건"을 찍지 않게 0 으로 떨어뜨린다. */
function count(value: number | undefined): string {
  return (value ?? 0).toLocaleString('ko-KR');
}

function Kpi({
  label,
  value,
  caption,
  warn = false,
}: {
  label: string;
  value: string;
  /** 숫자만으로는 오해할 수 있는 카드의 산출 근거 한 줄. */
  caption?: string;
  warn?: boolean;
}) {
  return (
    <li className="rounded-[14px] bg-paper px-3.5 py-3 forced-colors:border">
      <p className="text-[11.5px] font-semibold text-charcoal-3">{label}</p>
      <p
        className={`mt-1 truncate text-[17px] font-bold tabular-nums ${warn ? 'text-danger' : 'text-ink'}`}
      >
        {value}
      </p>
      {caption !== undefined && <p className="mt-0.5 text-xs tabular-nums text-charcoal-3">{caption}</p>}
    </li>
  );
}
