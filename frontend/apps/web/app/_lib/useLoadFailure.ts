'use client';

import { useState, type RefObject } from 'react';
import type { UseQueryResult } from '@tanstack/react-query';

import { useRetrySuccessFocus } from './useRetrySuccessFocus';

/** TanStack 조회 결과에서 쓰는 칸. */
type LoadFailureQuery = Pick<UseQueryResult<unknown, unknown>, 'data' | 'error' | 'isError' | 'fetchStatus' | 'isFetchedAfterMount'> & {
  refetch: () => Promise<unknown>;
};

/**
 * 받아 둔 것이 있어도 다시 받기가 실패하면 실패로 다루는 화면이 조회를 이것으로 감싸 넘긴다 —
 * 옛 계좌·폐기된 링크가 지금 값처럼 보이지 않게.
 */
export const withoutStaleData = (query: LoadFailureQuery): LoadFailureQuery => ({
  ...query,
  data: query.isError ? undefined : query.data,
});

/**
 * 받은 것이 없는 조회의 실패 안내와 다시 시도. 다시 받는 동안에도 안내를 그대로 두고(누른 버튼의 포커스가 남게),
 * 성공해 버튼이 사라지면 headingRef 로 포커스를 옮긴다. 화면의 로딩 조건은 `!isShown && isPending` 이다.
 */
export function useLoadFailure(query: LoadFailureQuery, headingRef?: RefObject<HTMLElement | null>) {
  // 재시도 대기 중 탭이 가려지면 fetchStatus 가 'paused' 로 멈춘다 — isFetching 이 아니라 idle 여부로 본다.
  // isError 도 본다 — 옛 값을 숨긴 실패 화면(withoutStaleData)에 돌아와 다시 받을 때도 잠근다. 옛 값이 있는 조회는 누를 때마다 취소하고 다시 보낸다.
  const isRetrying = query.fetchStatus !== 'idle' && (query.isError || query.isFetchedAfterMount) && query.data === undefined;
  const isShown = query.data === undefined && (query.isError || isRetrying);

  // 데이터 없는 조회를 다시 시작하면 TanStack 이 error 를 비운다 — 다시 받는 동안에도 같은 문구가 남게 마지막 실패를 기억한다.
  const [lastError, setLastError] = useState<Error | null>(null);
  if (query.error instanceof Error && query.error !== lastError) setLastError(query.error);

  const markRetry = useRetrySuccessFocus(headingRef, isShown, isRetrying);

  return {
    isShown,
    isRetrying,
    /** 마지막 실패 — isShown 일 때만 읽는다. */
    error: lastError,
    retry: () => {
      markRetry();
      void query.refetch();
    },
  };
}
