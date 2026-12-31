'use client';

import Link from 'next/link';
import { useState } from 'react';
import { ChevronRight } from 'lucide-react';
import { ADMIN_TRIAGE_QUEUE_LIMIT, useAdminPendingCountsQuery, useAdminTriageQueue } from '@duing/hooks';
import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';
import { DashboardCard } from '@/components/dashboard/DashboardCard';
import { Pagination } from '@/components/Pagination';
import { DASHBOARD_CHIP_TONE_CLASS } from '@/components/dashboard/dashboardChipTone';
import {
  ADMIN_TRIAGE_AREA_LABEL,
  INACTIVE_CLUB_TRIAGE_HREF,
  clubApprovalFallbackShown,
  presentTriageItem,
  triageQueueSummary,
} from './adminTriagePresentation';

const ROW_LINK_CLASS =
  'flex min-h-11 flex-wrap items-center gap-x-3 gap-y-1 rounded-md px-2 py-2 transition hover:bg-sage-tint focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ink max-md:flex-nowrap max-md:py-2.5';
// 모바일은 줄 끝 화살표가 단추 모양을 대신한다 — 문구는 링크 이름에 남긴다.
const ACTION_LABEL_CLASS = 'shrink-0 rounded-md border border-sage-soft bg-paper px-3 py-1.5 text-xs font-semibold text-ink max-md:sr-only';
const ROW_END_CLASS = 'ml-auto flex flex-wrap items-center justify-end gap-2 max-md:shrink-0 max-md:flex-nowrap';
const AREA_BADGE_CLASS = 'rounded border px-1.5 text-[11px] font-semibold max-md:text-xs';
// 데스크탑에서 이름이 한 줄인 카드의 높이(px) — 머리·요약·여백 80, 행 56(간격 포함), 페이지 이동 44. 행 여백을 바꾸면 같이 고친다.
const reservedCardHeight = (totalPendingCount: number): number =>
  80 +
  Math.min(totalPendingCount, ADMIN_TRIAGE_QUEUE_LIMIT) * 56 +
  (totalPendingCount > ADMIN_TRIAGE_QUEUE_LIMIT ? 44 : 0);

export function AdminTriageQueueCard() {
  const queue = useAdminTriageQueue();
  const pendingCountsQuery = useAdminPendingCountsQuery();
  const pendingCounts = pendingCountsQuery.data;
  // data 유무가 기준 — 재조회가 실패해도 받은 건수는 그대로 쓴다(사이드바 배지와 같은 기준).
  const countsLoading = pendingCounts === undefined && !pendingCountsQuery.isError;
  const countsFailed = pendingCounts === undefined && pendingCountsQuery.isError;
  const clubApprovalCount = pendingCounts?.clubApproval ?? 0;
  const summary = triageQueueSummary(queue.items.length > 0, pendingCounts?.totalPendingCount);
  const showClubApprovalFallback = clubApprovalFallbackShown(clubApprovalCount, queue.areas.CLUB_APPROVAL);
  // 운영 중단 미결도 같은 판정(건수 ≥1 인데 영역 행 0 — 100곳 초과·목록 실패·두 요청 사이 어긋남). 필드가 없으면(옛 백엔드) 0 이라 줄이 없다.
  const inactiveClubCount = pendingCounts?.inactiveClubPending ?? 0;
  const showInactiveClubFallback = clubApprovalFallbackShown(inactiveClubCount, queue.areas.INACTIVE_CLUB);
  // 건수가 행보다 먼저 온다 — 그만큼 자리를 잡아 두어 행이 늦게 와도 아래 카드가 거의 밀리지 않는다(모바일은 행이 조금 높고, 이름이 접힌 행만큼도 어긋난다).
  const expectedCount = queue.isLoading ? (pendingCounts?.totalPendingCount ?? 0) : 0;
  const reservedHeight = expectedCount > 0 ? reservedCardHeight(expectedCount) : undefined;
  const now = new Date();
  const [page, setPage] = useState(0);
  const totalPages = Math.ceil(queue.items.length / ADMIN_TRIAGE_QUEUE_LIMIT);
  // 처리해서 행이 줄면 마지막 페이지로 당긴다.
  const currentPage = Math.min(page, Math.max(totalPages - 1, 0));
  // 다 받은 뒤에만 당긴 값을 상태로 확정한다 — 받는 중에 잠깐 비었다 돌아오면 보던 페이지로 오고, 확정한 뒤에는 행이 다시 늘어도
  // 누르지 않은 페이지로 넘어가지 않는다. 렌더 중 갱신이라 React 가 effect 없이 곧바로 다시 그린다.
  if (!queue.isLoading && page !== currentPage) setPage(currentPage);
  const pageItems = queue.items.slice(currentPage * ADMIN_TRIAGE_QUEUE_LIMIT, (currentPage + 1) * ADMIN_TRIAGE_QUEUE_LIMIT);
  // 건수만 아는 줄은 시각 순 행 뒤에 오므로 마지막 페이지에만 둔다.
  const isLastPage = currentPage >= totalPages - 1;

  return (
    // 페이지를 넘기면 카드 첫머리(제목)로 스크롤·초점이 온다(Pagination). 상단 고정 바만큼 비킨다.
    <div data-pagination-anchor="" className="flex scroll-mt-16 flex-col md:scroll-mt-6 [&>*]:grow" style={{ minHeight: reservedHeight }}>
      <DashboardCard
        title="처리 대기열"
        // 목록이 먼저 0행으로 끝나도 건수(동아리 승인 줄)가 정해지기 전에는 "없어요"를 띄우지 않는다.
        isLoading={queue.isLoading || (countsLoading && queue.items.length === 0)}
        isError={queue.isError || countsFailed}
        isEmpty={queue.items.length === 0 && !showClubApprovalFallback && !showInactiveClubFallback}
        emptyText="처리할 대기 건이 없어요"
      >
        {/* 요약은 카드 머리(줄바꿈 없는 justify-between) 대신 본문 첫 줄 — 좁은 폭·큰 글씨에서 넘치지 않게. */}
        {summary ? <p className="mb-2 px-2 text-xs text-charcoal-3">{summary}</p> : null}
        <ul className="flex flex-col gap-1 max-md:gap-0 max-md:divide-y max-md:divide-line">
          {pageItems.map((item) => {
            const row = presentTriageItem(item, now);
            return (
              <li key={row.key}>
                {/* 행 전체가 링크 하나 — 같은 이름의 버튼이 여러 개 생기지 않게 처리 문구는 span 이다. */}
                <Link href={toRoute(row.href)} className={ROW_LINK_CLASS}>
                  <span className="min-w-0 flex-1 basis-56">
                    <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                      <span
                        className={cn(
                          AREA_BADGE_CLASS,
                          row.isDanger ? 'border-coral/40 text-coral-deep' : 'border-line text-charcoal-2',
                        )}
                      >
                        {row.areaLabel}
                      </span>
                      {/* flex 자식은 min-w-0 이 없으면 공백 없는 긴 토큰에서 줄어들지 못해 break-words 가 듣지 않는다. */}
                      <span className="min-w-0 break-words break-keep text-sm font-medium text-charcoal">{row.title}</span>
                    </span>
                    {row.context ? <span className="block break-words break-keep text-xs text-charcoal-3 max-md:text-[13px]">{row.context}</span> : null}
                  </span>
                  {/* 칩과 처리 문구는 함께 줄을 바꾼다 — 따로 바꾸면 행마다 처리 문구 자리가 달라진다. */}
                  <span className={ROW_END_CLASS}>
                    <span className={cn('max-w-full break-keep rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums', DASHBOARD_CHIP_TONE_CLASS[row.chip.tone])}>
                      {row.chip.text}
                    </span>
                    <span className={ACTION_LABEL_CLASS}>{row.actionLabel}</span>
                    <RowArrow />
                  </span>
                </Link>
              </li>
            );
          })}
          {isLastPage && showClubApprovalFallback ? (
            <li>
              {/* 동아리 승인을 시각 순 행으로 못 넣었을 때(시각 모름·목록 실패 등) 건수만 아는 한 줄 — 승인 대기가 홈에서 사라지지 않게. */}
              <Link href={toRoute('/admin/clubs')} className={ROW_LINK_CLASS}>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={cn(AREA_BADGE_CLASS, 'border-line text-charcoal-2')}>동아리 승인</span>
                    <span className="break-keep text-sm font-medium text-charcoal">승인 대기 {clubApprovalCount}건</span>
                  </span>
                  <span className="block break-keep text-xs text-charcoal-3 max-md:text-[13px]">신청 시각을 알 수 없어요</span>
                </span>
                <span className={ROW_END_CLASS}>
                  <span className={ACTION_LABEL_CLASS}>승인 검토</span>
                  <RowArrow />
                </span>
              </Link>
            </li>
          ) : null}
          {isLastPage && showInactiveClubFallback ? (
            <li>
              {/* 운영 중단 미결을 시각 순 행으로 못 넣었을 때 건수만 아는 한 줄 — "운영 중단 미결 N곳"이 홈에서 사라지지 않게. */}
              <Link href={toRoute(INACTIVE_CLUB_TRIAGE_HREF)} className={ROW_LINK_CLASS}>
                <span className="min-w-0 flex-1 basis-56">
                  <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span className={cn(AREA_BADGE_CLASS, 'border-line text-charcoal-2')}>
                      {ADMIN_TRIAGE_AREA_LABEL.INACTIVE_CLUB}
                    </span>
                    <span className="break-keep text-sm font-medium text-charcoal">{inactiveClubCount}곳</span>
                  </span>
                  <span className="block break-keep text-xs text-charcoal-3 max-md:text-[13px]">동아리 목록에서 확인해 주세요</span>
                </span>
                <span className={ROW_END_CLASS}>
                  <span className={ACTION_LABEL_CLASS}>미결 정리</span>
                  <RowArrow />
                </span>
              </Link>
            </li>
          ) : null}
        </ul>
        <Pagination page={currentPage} totalPages={totalPages} onChange={setPage} ariaLabel="처리 대기열 페이지" className="mt-3" />
      </DashboardCard>
    </div>
  );
}

function RowArrow() {
  return <ChevronRight size={16} aria-hidden className="shrink-0 text-charcoal-3 md:hidden" />;
}
