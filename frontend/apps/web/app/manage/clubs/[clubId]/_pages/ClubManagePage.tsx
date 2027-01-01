'use client';

import { use, useId, useState } from 'react';
import Link from 'next/link';
import { useLatestPromotionRequestQuery, useManagedClubsQuery } from '@duing/hooks';
import { cn } from '@/app/_lib/cn';
import { toRoute } from '../../../../_lib/route';
import { PromotionRequestModal } from '../_components/PromotionRequestModal';
import { promotionRequestBadgeText, promotionRequestStatusChip } from '../_lib/promotionRequestStatus';
import { ClubSetupCard } from '../../../_components/dashboard/ClubSetupCard';
import { DashboardCardGrid } from '../../../_components/dashboard/DashboardCardGrid';
import { DashboardHeadline } from '../../../_components/dashboard/DashboardHeadline';

// 권한 가드는 [clubId]/layout.tsx 의 ManageGuard 공통이라 이 페이지에는 두지 않는다.
export function ClubManagePage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId: clubIdParam } = use(params);
  const currentClubId = Number(clubIdParam);

  const [promotionOpen, setPromotionOpen] = useState(false);
  const promotionBadgeId = useId();

  const { data: managedClubs } = useManagedClubsQuery();
  // 로딩·오류(404 포함)면 undefined — 배지 없이 버튼을 지금처럼 열어 둔다(fail-open).
  const { data: latestPromotionRequest } = useLatestPromotionRequestQuery(currentClubId);

  const currentManagedClub = managedClubs?.find(
    (managedClub) => managedClub.clubId === currentClubId,
  );

  const promotionBadgeText = latestPromotionRequest
    ? promotionRequestBadgeText(latestPromotionRequest, new Date())
    : null;
  const isPromotionPending = latestPromotionRequest?.status === 'PENDING';

  return (
    <div className="duing mx-auto max-w-5xl px-6 py-8">
      <header className="mb-8 flex flex-wrap items-center gap-2">
        {/* 제목과 보조 줄은 한 블록. sm 미만에서는 한 줄을 다 써 긴 이름이 버튼 곁에서 몇 줄로 꺾이지 않게 하고, 버튼 묶음은 다음 줄로. */}
        <div className="flex-1 max-sm:basis-full">
          <h1 className="text-xl font-bold break-keep [overflow-wrap:anywhere] max-md:sr-only">
            {currentManagedClub?.clubName ?? '동아리'}
          </h1>
          <DashboardHeadline clubId={currentClubId} />
        </div>
        {/* 버튼 둘과 배지는 한 묶음 — 동아리 이름이 길어도 갈라지지 않고 함께 다음 줄로 내려간다.
            배지는 DOM 에서 버튼 뒤(읽기 순서: 제목 → 버튼 → 배지). lg 미만은 버튼 줄 바로 아래 — 묶음이 놓인 쪽(sm 미만 왼쪽, 그 위 오른쪽)으로 붙이고,
            lg 이상은 order-first 로 버튼 왼쪽. */}
        <div className="flex shrink-0 flex-col items-start gap-2 sm:items-end lg:flex-row lg:items-center">
          <div className="flex items-center gap-2">
            {/* 대기 중이면 disabled 대신 aria-disabled — 제출 직후 재조회로 잠겨도 포커스가 body 로 빠지지 않고, Tab 으로 닿아 배지 설명이 읽힌다. */}
            <button
              type="button"
              onClick={() => {
                if (!isPromotionPending) setPromotionOpen(true);
              }}
              aria-disabled={isPromotionPending || undefined}
              aria-describedby={promotionBadgeText !== null ? promotionBadgeId : undefined}
              className="rounded-lg border border-line px-4 py-2 text-sm font-medium text-charcoal-2 hover:border-ink hover:text-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-50 aria-disabled:hover:border-line aria-disabled:hover:text-charcoal-2"
            >
              홍보 요청
            </button>
            <Link
              href={toRoute(`/manage/clubs/${currentClubId}/recruitments/new`)}
              className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper hover:bg-ink-deep"
            >
              신규 모집 작성
            </Link>
          </div>
          {latestPromotionRequest && promotionBadgeText !== null && (
            <p className="lg:order-first">
              <span
                id={promotionBadgeId}
                className={cn(
                  'inline-flex rounded-full px-2.5 py-1 text-xs font-semibold',
                  promotionRequestStatusChip(latestPromotionRequest.status).badgeClass,
                )}
              >
                {promotionBadgeText}
              </span>
            </p>
          )}
        </div>
      </header>

      <ClubSetupCard clubId={currentClubId} />
      <DashboardCardGrid clubId={currentClubId} />

      {promotionOpen && currentManagedClub && (
        <PromotionRequestModal
          clubId={currentClubId}
          clubName={currentManagedClub.clubName}
          latestRequest={latestPromotionRequest ?? null}
          onClose={() => setPromotionOpen(false)}
        />
      )}
    </div>
  );
}
