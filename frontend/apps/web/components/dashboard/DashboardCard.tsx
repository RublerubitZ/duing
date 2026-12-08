'use client';

import { notifyManager, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';
import { LoadingGate } from '@/components/loading/LoadingGate';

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

type ErrorBranch = 'failedEmpty' | 'partial';

export function DashboardCard({ title, badge, isLoading, isError, isEmpty, emptyText, children, footer }: DashboardCardProps) {
  const queryClient = useQueryClient();
  const headingRef = useRef<HTMLHeadingElement>(null);
  const [retryingBranch, setRetryingBranch] = useState<ErrorBranch | null>(null);
  // 마지막으로 누른 분기 — 다시 받은 뒤 분기가 바뀌면(전부 실패 → 일부 실패) 버튼이 다른 자리에 새로 그려져 포커스가 body 로 빠지므로 '버튼 사라짐'으로 본다
  const [pressedBranch, setPressedBranch] = useState<ErrorBranch | null>(null);
  const isRetrying = retryingBranch !== null;
  // 다시 받는 동안은 누른 때의 안내를 그대로 둔다 — 데이터 없는 실패 쿼리는 재조회 시작 때 pending 으로 돌아가 isLoading 이 참이 되는데,
  // 로딩으로 바꾸면 누른 버튼이 사라져 포커스가 body 로 빠진다
  const errorBranch: ErrorBranch | null = retryingBranch ?? (isLoading || !isError ? null : isEmpty ? 'failedEmpty' : 'partial');
  // 조회 실패로 비었으면 "없어요"·건수 배지가 사실처럼 보이지 않게 오류 안내로 바꾸고, 데이터와 무관한 푸터(바로가기)는 남긴다
  const isFailedEmpty = errorBranch === 'failedEmpty';
  const markRetry = useRetrySuccessFocus(headingRef, errorBranch !== null && errorBranch === pressedBranch, isRetrying);

  // 카드 훅이 여러 쿼리를 묶어 어느 쿼리가 실패했는지 카드가 모른다 — 화면에서 실패한 활성 쿼리를 한꺼번에 다시 부른다(같은 쿼리를 쓰는 카드도 함께 풀린다)
  const retry = async () => {
    if (errorBranch === null || isRetrying) return;
    markRetry();
    setPressedBranch(errorBranch);
    setRetryingBranch(errorBranch);
    try {
      // cancelRefetch: false — 다른 카드의 버튼이 이미 진행 중인 재조회를 취소하고 다시 보내지 않게 한다
      await queryClient.refetchQueries({ type: 'active', predicate: (query) => query.state.status === 'error' }, { cancelRefetch: false });
    } finally {
      // 옵저버 알림은 notifyManager 로 늦게 나간다 — 부모 props 가 새 결과로 바뀐 뒤에 내려야 로딩이 한 번 끼어 버튼이 사라지지 않는다
      // 옵저버 알림 순서(먼저 예약된 알림이 먼저 나간다)에 기댄다 — 어긋나면 '실패 뒤 포커스' 테스트가 깨진다
      await new Promise<void>((resolve) => notifyManager.schedule(resolve));
      setRetryingBranch(null);
    }
  };

  const retryLabel = isRetrying ? '다시 불러오는 중' : '다시 시도';
  // disabled 는 포커스를 떨어뜨리므로 aria-disabled 로 잠그고 누름은 무시한다(ListLoadError 와 같다).
  // 여러 카드가 함께 실패하면 같은 버튼이 여럿이라 이름에 카드 제목을 붙인다
  const retryButton = (
    <button
      type="button"
      onClick={retry}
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
      {(errorBranch !== null || (!isLoading && !isEmpty)) && footer ? <div className="mt-auto pt-3">{footer}</div> : null}
    </section>
  );
}
