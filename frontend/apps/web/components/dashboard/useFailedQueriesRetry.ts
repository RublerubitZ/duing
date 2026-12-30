'use client';

import { notifyManager, useQueryClient } from '@tanstack/react-query';
import { useState, type RefObject } from 'react';

import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';

/** 여러 조회를 묶은 카드의 실패 안내 — 받은 것이 하나도 없거나(failedEmpty) 일부만 실패했다(partial). */
export type ErrorBranch = 'failedEmpty' | 'partial';

/**
 * 여러 조회를 묶어 실패를 한 번만 알리는 곳의 다시 시도(대시보드 카드·모집 상세 할 일 카드·새 모집 작성).
 * 누르면 화면에서 실패한 활성 조회를 함께 다시 부르고, 끝날 때까지 누른 때의 안내를 그대로 둔다.
 *
 * @param currentBranch 지금 조회 상태로 본 실패 안내 — 로딩·성공이면 null.
 * @param headingRef 성공해 버튼이 사라지면 포커스를 받을 카드 제목.
 */
export function useFailedQueriesRetry(currentBranch: ErrorBranch | null, headingRef: RefObject<HTMLElement | null>) {
  const queryClient = useQueryClient();
  const [retryingBranch, setRetryingBranch] = useState<ErrorBranch | null>(null);
  // 마지막으로 누른 분기 — 다시 받은 뒤 분기가 바뀌면(전부 실패 → 일부 실패) 버튼이 다른 자리에 새로 그려져 포커스가 body 로 빠지므로 '버튼 사라짐'으로 본다
  const [pressedBranch, setPressedBranch] = useState<ErrorBranch | null>(null);
  const isRetrying = retryingBranch !== null;
  // 다시 받는 동안은 누른 때의 안내를 그대로 둔다 — 데이터 없는 실패 쿼리는 재조회 시작 때 pending 으로 돌아가 isLoading 이 참이 되는데,
  // 로딩으로 바꾸면 누른 버튼이 사라져 포커스가 body 로 빠진다
  const errorBranch = retryingBranch ?? currentBranch;
  const isPressedRetryShown = errorBranch !== null && errorBranch === pressedBranch;
  const markRetry = useRetrySuccessFocus(headingRef, isPressedRetryShown, isRetrying);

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

  return { errorBranch, isRetrying, isPressedRetryShown, retry };
}
