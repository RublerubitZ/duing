'use client';

import { use, useId, useRef } from 'react';
import { useClubDetailQuery, useUpdateClubMutation } from '@duing/hooks';
import { RetryButton } from '@/app/_components/RetryButton';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { ClubInfoForm } from './_components/ClubInfoForm';
import { LoadingGate } from '@/components/loading/LoadingGate';

// 권한 가드는 [clubId]/layout.tsx 의 ManageGuard 공통이라 이 페이지에는 두지 않는다.
export default function ClubInfoPage({
  params,
}: {
  params: Promise<{ clubId: string }>;
}) {
  const { clubId: clubIdParam } = use(params);
  const currentClubId = Number(clubIdParam);

  const detailQuery = useClubDetailQuery(isNaN(currentClubId) ? undefined : currentClubId);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailureId = useId();
  const loadFailure = useLoadFailure(detailQuery, headingRef);
  const updateMutation = useUpdateClubMutation(currentClubId);

  if (loadFailure.isShown) {
    return (
      <div className="p-6">
        <p id={loadFailureId} className="text-sm text-charcoal-3">동아리 정보를 불러올 수 없습니다.</p>
        <RetryButton onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} describedBy={loadFailureId} className="mt-3" />
      </div>
    );
  }

  if (!detailQuery.data) {
    return <LoadingGate label="동아리 정보 불러오는 중" />;
  }

  // 동아리 정보 수정은 운영진(LEADER/OFFICER) 공통 권한 — 역할별 읽기 전용 분기를 두지 않는다.
  return <ClubInfoForm detail={detailQuery.data} mode="leader" mutation={updateMutation} headingRef={headingRef} />;
}
