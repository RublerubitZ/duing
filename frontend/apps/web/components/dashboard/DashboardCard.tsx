'use client';

import { useRef } from 'react';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { useRetryFailedStatus } from '@/app/_lib/useRetryFailedStatus';
import { useFailedQueriesRetry } from './useFailedQueriesRetry';

import type { ReactNode } from 'react';

type DashboardCardProps = {
  title: string;
  badge?: ReactNode;
  isLoading?: boolean;
  isError?: boolean;
  isEmpty?: boolean;
  emptyText?: string;
  children?: ReactNode;
  footer?: ReactNode;
};

export function DashboardCard({ title, badge, isLoading, isError, isEmpty, emptyText, children, footer }: DashboardCardProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const { errorBranch, isRetrying, isPressedRetryShown, retry } = useFailedQueriesRetry(isLoading || !isError ? null : isEmpty ? 'failedEmpty' : 'partial', headingRef);
  const { status: retryFailedStatus, markRetryPressed } = useRetryFailedStatus(isRetrying, isPressedRetryShown);
  // 조회 실패로 비었으면 "없어요"·건수 배지가 사실처럼 보이지 않게 오류 안내로 바꾸고, 데이터와 무관한 푸터(바로가기)는 남긴다
  const isFailedEmpty = errorBranch === 'failedEmpty';

  const retryLabel = isRetrying ? '다시 불러오는 중' : '다시 시도';
  // disabled 는 포커스를 떨어뜨리므로 aria-disabled 로 잠그고 누름은 무시한다(ListLoadError 와 같다).
  // 여러 카드가 함께 실패하면 같은 버튼이 여럿이라 이름에 카드 제목을 붙인다
  const retryButton = (
    <button
      type="button"
      onClick={() => {
        markRetryPressed();
        void retry();
      }}
      aria-disabled={isRetrying || undefined}
      aria-label={`${title} ${retryLabel}`}
      className="no-print btn btn-ghost btn-sm"
    >
      {retryLabel}
    </button>
  );

  // flex-col + 푸터 mt-auto — 나란한 카드와 높이를 맞춰 늘어나도 바로가기는 바닥에 붙는다.
  return (
    <section className="card flex flex-col p-4 transition hover:shadow-2">
      <header className="mb-3 flex items-center justify-between">
        <h2 ref={headingRef} tabIndex={-1} className="text-sm font-semibold text-charcoal outline-none">{title}</h2>
        {isFailedEmpty ? null : badge}
      </header>
      {errorBranch === null && isLoading ? (
        <LoadingGate className="min-h-0 py-6" />
      ) : isFailedEmpty ? (
        // alert 를 쓰지 않는다 — 같은 쿼리를 쓰는 카드들이 함께 실패하면 같은 문장이 연달아 낭독된다(맥락은 카드 제목)
        <div className="rounded-md bg-graysoft py-6 text-center text-sm text-charcoal-2">
          <p>불러오지 못했어요. 잠시 후 다시 시도해 주세요.</p>
          <div className="mt-2 flex justify-center">{retryButton}</div>
        </div>
      ) : errorBranch === null && isEmpty ? (
        <p className="rounded-md bg-graysoft py-6 text-center text-sm text-charcoal-3">{emptyText ?? ''}</p>
      ) : (
        <>
          {children}
          {/* 일부 조회·재조회만 실패했으면 받은 내용은 두고, 오래됐거나 빠졌을 수 있다고만 알린다 */}
          {errorBranch === 'partial' ? (
            <div className="mt-2 flex items-center gap-2">
              <p className="text-xs text-charcoal-3">일부 정보를 불러오지 못했어요.</p>
              {retryButton}
            </div>
          ) : null}
        </>
      )}
      {errorBranch !== null && retryFailedStatus}
      {(errorBranch !== null || (!isLoading && !isEmpty)) && footer ? <div className="mt-auto pt-3">{footer}</div> : null}
    </section>
  );
}
