'use client';

import { useCallback, useEffect, useRef, type RefObject } from 'react';

/**
 * 목록 '다시 시도'가 성공하면 실패 안내와 함께 누른 버튼이 사라져 포커스가 문서(body)로 빠진다 — 그때 제목으로 옮긴다(#1776).
 * 사용자가 눌러 시작한 다시 시도만 본다. 처음 조회·백그라운드 재조회의 성공, 누른 다시 시도가 실패로 끝난 뒤의 성공은 건드리지 않고,
 * 그사이 사용자가 다른 곳으로 포커스를 옮겼으면(body 가 아니면) 그대로 둔다. 알림은 따로 주지 않는다 — 제목에 포커스가 가면 스크린리더가 제목을 읽는다.
 * 제목은 tabIndex={-1}·outline-none 으로 둔다(주간 브리핑 첫 구역·정보 확인 창 제목 선례).
 *
 * @param headingRef 옮길 제목 — 없으면 옮기지 않는다.
 * @param isRetryShown 다시 시도 버튼(실패 안내)이 지금 그려져 있는가 — 거짓으로 바뀌는 때가 버튼이 사라지는 때다.
 * @param isRetrying 실패 뒤 다시 받는 중(화면마다 이미 있는 fetchStatus 기준 판정) — 버튼이 남은 채 이것이 풀리면 다시 시도가 실패한 것이다.
 * @returns 다시 시도 버튼을 누를 때 부르는 함수.
 */
export function useRetrySuccessFocus(
  headingRef: RefObject<HTMLElement | null> | undefined,
  isRetryShown: boolean,
  isRetrying: boolean,
) {
  // shortcut: 실패는 '받는 중이 풀렸는데 버튼이 남음'으로만 안다 — 받는 중이 한 번도 그려지지 않고 실패하면 표시가 남아 다음 성공 때(포커스가 body 일 때만) 옮긴다. 문제가 되면 refetch 결과로 지운다.
  const isAwaitingRetryRef = useRef(false);

  useEffect(() => {
    if (!isAwaitingRetryRef.current || isRetrying) return;
    isAwaitingRetryRef.current = false;
    if (isRetryShown) return;
    const focusedElement = document.activeElement;
    // 화면은 움직이지 않는다 — 받는 사이 휠로 다른 곳을 보고 있었거나(휠은 포커스를 바꾸지 않는다) 제목이 화면 위쪽 멀리 있으면(회비 화면) 끌려 올라간다.
    // 키보드는 다음 Tab 에서 제목 자리부터 이어진다(오버레이 포커스 복귀 선례와 같다).
    if (focusedElement === null || focusedElement === document.body) headingRef?.current?.focus({ preventScroll: true });
  }, [isRetryShown, isRetrying, headingRef]);

  return useCallback(() => {
    isAwaitingRetryRef.current = true;
  }, []);
}
