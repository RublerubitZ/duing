'use client';

import { use, useId, useRef } from 'react';
import Link from 'next/link';
import {
  useRecruitmentStatsSummaryQuery,
  useRecruitmentStatsDailyQuery,
  useRecruitmentStatsFunnelQuery,
  useRecruitmentDetailQuery,
} from '@duing/hooks';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { RetryButton } from '@/app/_components/RetryButton';
import { useLoadFailure, withoutStaleData } from '@/app/_lib/useLoadFailure';
import { toRoute } from '../../../../../../../_lib/route';
import { SummaryCards } from './SummaryCards';
import { DailyLineChart } from './DailyLineChart';
import { FunnelChart } from './FunnelChart';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { ArrowLeft } from '@/components/duing/Icon';

type StatsClientProps = {
  params: Promise<{ clubId: string; recruitmentId: string }>;
};

export function StatsClient({ params }: StatsClientProps) {
  const { clubId: clubIdParam, recruitmentId: recruitmentIdParam } = use(params);
  const clubId = Number(clubIdParam);
  const recruitmentId = Number(recruitmentIdParam);

  const safeRecruitmentId = isNaN(recruitmentId) ? undefined : recruitmentId;

  const recruitmentQuery = useRecruitmentDetailQuery(safeRecruitmentId);
  const recruitment = recruitmentQuery.data;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const recruitmentFailure = useLoadFailure(recruitmentQuery, headingRef);

  const summaryQuery = useRecruitmentStatsSummaryQuery(safeRecruitmentId);
  const summaryHeadingRef = useRef<HTMLHeadingElement>(null);
  const summaryFailureId = useId();
  const summaryFailure = useLoadFailure(withoutStaleData(summaryQuery), summaryHeadingRef);

  const dailyQuery = useRecruitmentStatsDailyQuery(safeRecruitmentId);
  const dailyHeadingRef = useRef<HTMLHeadingElement>(null);
  const dailyFailureId = useId();
  const dailyFailure = useLoadFailure(withoutStaleData(dailyQuery), dailyHeadingRef);

  const funnelQuery = useRecruitmentStatsFunnelQuery(safeRecruitmentId);
  const funnelHeadingRef = useRef<HTMLHeadingElement>(null);
  const funnelFailureId = useId();
  const funnelFailure = useLoadFailure(withoutStaleData(funnelQuery), funnelHeadingRef);

  // 외부 폼 모집은 통계가 전부 0 으로 온다 — 모집을 받기 전에는 그 0 이 진짜인지 몰라 통계를 그리지 않는다.
  if (recruitmentFailure.isShown) {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <ListLoadError
          message="모집 정보를 불러오지 못했어요."
          onRetry={() => {
            // 함께 실패한 통계도 다시 받는다 — 모집이 온 뒤 칸마다 다시 시도를 또 누르지 않게.
            [recruitmentFailure, summaryFailure, dailyFailure, funnelFailure]
              .filter((failure) => failure.isShown)
              .forEach((failure) => failure.retry());
          }}
          isRetrying={recruitmentFailure.isRetrying}
        />
      </div>
    );
  }

  if (!recruitment) {
    return <LoadingGate label="모집 정보 불러오는 중" />;
  }

  const detailPath = toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}`);

  // 외부 폼 모집은 지원서를 두잉에서 받지 않아 통계가 전부 0 이다 — 빈 차트 대신 안내를 보여준다(§5.1).
  if (recruitment.applicationMode === 'EXTERNAL') {
    return (
      <div className="mx-auto max-w-3xl px-6 py-10">
        <div className="mb-8 flex flex-col gap-1">
          <Link href={detailPath} className="inline-flex items-center gap-1 text-sm text-charcoal-3 hover:text-charcoal max-md:hidden">
            <ArrowLeft size={14} aria-hidden />
            모집 상세로 돌아가기
          </Link>
          <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-ink-deep outline-none">
            <span className="max-md:sr-only">통계 — </span>
            {recruitment.title}
          </h1>
        </div>
        <div className="rounded-xl bg-paper px-6 py-8 text-center forced-colors:border">
          <p className="text-sm text-charcoal-2">
            외부 폼 모집은 지원서를 두잉에서 받지 않아 통계를 제공하지 않아요.
          </p>
          <Link href={detailPath} className="mt-3 inline-block text-sm text-sky-deep hover:underline">
            모집 상세로 이동
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-6 py-10">
      {/* 헤더 */}
      <div className="mb-8 flex flex-col gap-1">
        <Link
          href={toRoute(`/manage/clubs/${clubId}/recruitments/${recruitmentId}`)}
          className="inline-flex items-center gap-1 text-sm text-charcoal-3 hover:text-charcoal max-md:hidden"
        >
          <ArrowLeft size={14} aria-hidden />
          모집 상세로 돌아가기
        </Link>
        {/* 모바일 헤더에 '통계' 가 있어 본문에는 모집 제목만 보인다. */}
        <h1 ref={headingRef} tabIndex={-1} className="text-xl font-bold text-ink-deep outline-none">
          <span className="max-md:sr-only">통계 — </span>
          {recruitment.title}
        </h1>
      </div>

      {/* Summary 카드 */}
      <section className="mb-8">
        <h2 ref={summaryHeadingRef} tabIndex={-1} className="mb-3 text-sm font-semibold text-charcoal outline-none">지원 현황</h2>
        {!summaryFailure.isShown && summaryQuery.isPending && (
          <LoadingGate label="지원 현황 불러오는 중" className="min-h-0 py-8" />
        )}
        {summaryFailure.isShown && (
          <>
            <p id={summaryFailureId} className="text-sm text-coral-deep">지원 현황 데이터를 불러올 수 없습니다.</p>
            <RetryButton onRetry={summaryFailure.retry} isRetrying={summaryFailure.isRetrying} describedBy={summaryFailureId} className="mt-3" />
          </>
        )}
        {summaryQuery.data && (
          <SummaryCards statsSummary={summaryQuery.data} />
        )}
      </section>

      {/* 일자별 라인 차트 */}
      <section className="mb-8">
        <h2 ref={dailyHeadingRef} tabIndex={-1} className="mb-3 text-sm font-semibold text-charcoal outline-none">일자별 지원 추이</h2>
        <div className="rounded-xl bg-white p-4 forced-colors:border">
          {!dailyFailure.isShown && dailyQuery.isPending && (
            <LoadingGate label="일자별 지원 추이 불러오는 중" className="min-h-0 py-8" />
          )}
          {dailyFailure.isShown && (
            <div className="py-6 text-center">
              <p id={dailyFailureId} className="text-sm text-coral-deep">일자별 데이터를 불러올 수 없습니다.</p>
              <RetryButton onRetry={dailyFailure.retry} isRetrying={dailyFailure.isRetrying} describedBy={dailyFailureId} className="mt-3" />
            </div>
          )}
          {dailyQuery.data && (
            <DailyLineChart dailyPoints={dailyQuery.data} />
          )}
        </div>
      </section>

      {/* Funnel 차트 */}
      <section className="mb-8">
        <h2 ref={funnelHeadingRef} tabIndex={-1} className="mb-3 text-sm font-semibold text-charcoal outline-none">전형 단계별 현황</h2>
        <div className="rounded-xl bg-white p-4 forced-colors:border">
          {!funnelFailure.isShown && funnelQuery.isPending && (
            <LoadingGate label="전형 단계별 현황 불러오는 중" className="min-h-0 py-8" />
          )}
          {funnelFailure.isShown && (
            <div className="py-6 text-center">
              <p id={funnelFailureId} className="text-sm text-coral-deep">전형 데이터를 불러올 수 없습니다.</p>
              <RetryButton onRetry={funnelFailure.retry} isRetrying={funnelFailure.isRetrying} describedBy={funnelFailureId} className="mt-3" />
            </div>
          )}
          {funnelQuery.data && (
            <FunnelChart funnelData={funnelQuery.data} />
          )}
        </div>
      </section>
    </div>
  );
}
