'use client';

import { useJoinRequestsQuery } from '@duing/hooks';

type Props = {
  clubId: number;
};

/** 가입 요청 화면의 헤더 요약 — 화면이 부르는 대기 목록과 같은 쿼리라 요청이 늘지 않는다. */
export function JoinRequestsHeaderSummary({ clubId }: Props) {
  const pendingQuery = useJoinRequestsQuery(clubId, 'PENDING');
  // 재조회가 실패해도 옛 목록은 남는다 — 본문이 오류를 보이는 동안 옛 인원을 말하지 않는다.
  if (!pendingQuery.isSuccess) return null;
  const pendingCount = pendingQuery.data.length;
  return pendingCount === 0 ? '승인을 기다리는 사람이 없어요' : `승인을 기다리는 사람 ${pendingCount}명`;
}
