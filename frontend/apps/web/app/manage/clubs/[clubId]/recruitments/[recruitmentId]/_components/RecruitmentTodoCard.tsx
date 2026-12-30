'use client';

import { useId, useRef } from 'react';
import { useRecruitmentActionItems } from '@duing/hooks';
import { RetryButton } from '@/app/_components/RetryButton';
import { DashboardTaskGroupList } from '@/app/manage/_components/dashboard/DashboardTaskGroupList';
import { useFailedQueriesRetry } from '@/components/dashboard/useFailedQueriesRetry';
import { Skeleton } from '@/components/loading/Skeleton';
import { PendingApplicantsPreview } from './PendingApplicantsPreview';
import type { RecruitmentDetail } from '@duing/types';

/** 모집 상세 맨 위 "이 모집에서 할 일" — 운영진 홈과 같은 규칙의 이 모집 할 일 + 먼저 볼 지원서. 자체 폼 모집만 그린다(부르는 쪽). */
export function RecruitmentTodoCard({ clubId, recruitment }: { clubId: number; recruitment: RecruitmentDetail }) {
  const headingId = useId();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const failureId = useId();
  const { groups, submittedCount, isLoading, isError } = useRecruitmentActionItems(recruitment);
  const isOpen = recruitment.status === 'OPEN';
  const hasItems = groups.length > 0;
  const now = new Date();
  const { errorBranch, isRetrying, retry } = useFailedQueriesRetry(isLoading || !isError ? null : hasItems ? 'partial' : 'failedEmpty', headingRef);
  const retryButton = <RetryButton onRetry={retry} isRetrying={isRetrying} describedBy={failureId} className="ml-2 mt-2" />;

  // 마감 모집은 로딩 중·할 일 0 이면 자리를 두지 않는다 — 카드가 나타났다 사라지며 아래 내용이 당겨지지 않게. 실패를 다시 받는 동안은 둔다.
  if (!isOpen && errorBranch === null && (isLoading || !hasItems)) return null;

  return (
    <section aria-labelledby={headingId} className="card mb-6 p-4">
      <h2 ref={headingRef} id={headingId} tabIndex={-1} className="text-sm font-semibold text-charcoal outline-none">이 모집에서 할 일</h2>
      <div className="mt-3">
        {errorBranch === 'failedEmpty' ? (
          <>
            <p id={failureId} className="px-2 text-sm text-charcoal-3">할 일을 불러오지 못했어요.</p>
            {retryButton}
          </>
        ) : errorBranch === null && isLoading ? (
          <div className="animate-pulse space-y-2 motion-reduce:animate-none">
            <Skeleton className="h-4 w-20" />
            <Skeleton className="h-11 w-full" />
            <Skeleton className="h-11 w-full" />
          </div>
        ) : hasItems ? (
          <>
            {/* 일부 실패면 건수를 숨긴다 — 일부만 센 숫자가 사실처럼 보이지 않게(홈과 같은 규칙) */}
            <DashboardTaskGroupList clubId={clubId} groups={groups} now={now} variant="recruitment" showCounts={errorBranch === null} />
            {errorBranch === 'partial' ? (
              <>
                <p id={failureId} className="mt-2 px-2 text-xs text-charcoal-3">일부 할 일을 불러오지 못했어요.</p>
                {retryButton}
              </>
            ) : null}
          </>
        ) : (
          <p className="px-2 text-sm text-charcoal-3">지금 처리할 일이 없어요.</p>
        )}
      </div>
      {/* 할 일 실패와 미리보기는 서로를 지우지 않는다 — 미리보기는 자기 조회의 로딩·실패를 그린다 */}
      {isOpen && submittedCount !== undefined && submittedCount > 0 ? (
        <PendingApplicantsPreview clubId={clubId} recruitmentId={recruitment.id} submittedCount={submittedCount} now={now} />
      ) : null}
    </section>
  );
}
