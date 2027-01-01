'use client';

import { useInterviewRoundCandidatesQuery } from '@duing/hooks';

import { useIsBelowMd } from '../../_lib/useIsBelowMd';

type Props = {
  recruitmentId: number;
};

/** 면접 관리 화면의 헤더 요약 — 데스크탑에서는 헤더가 CSS 로 숨어 있을 뿐이라, 모바일일 때만 조회한다. */
export function InterviewHeaderSummary({ recruitmentId }: Props) {
  return useIsBelowMd() ? <InterviewSummaryText recruitmentId={recruitmentId} /> : null;
}

function InterviewSummaryText({ recruitmentId }: Props) {
  // 본문의 면접 대기열과 같은 쿼리다(미결정 지원자 제외).
  const candidatesQuery = useInterviewRoundCandidatesQuery(recruitmentId, false);
  // 재조회가 실패해도 옛 목록은 남는다 — 본문이 오류를 보이는 동안 옛 인원을 말하지 않는다.
  if (!candidatesQuery.isSuccess) return null;
  const waitingCount = candidatesQuery.data.length;
  return waitingCount === 0 ? '면접을 기다리는 사람이 없어요' : `면접을 기다리는 사람 ${waitingCount}명`;
}
