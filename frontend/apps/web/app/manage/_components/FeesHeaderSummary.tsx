'use client';

import { useClubFeeSummaryQuery } from '@duing/hooks';

import { formatWon } from '../../_lib/feeLabels';
import { useIsBelowMd } from '../../_lib/useIsBelowMd';

type Props = {
  clubId: number;
};

/** 회비 화면의 헤더 요약 — 데스크탑에서는 헤더가 CSS 로 숨어 있을 뿐이라, 모바일일 때만 조회한다. */
export function FeesHeaderSummary({ clubId }: Props) {
  return useIsBelowMd() ? <FeesSummaryText clubId={clubId} /> : null;
}

function FeesSummaryText({ clubId }: Props) {
  // 청구 탭의 '전체 기간' 수납 현황 카드와 같은 쿼리다. 그 탭은 이번 학기로 열려 숫자가 다르므로 기간을 적는다.
  const summaryQuery = useClubFeeSummaryQuery(clubId, {});
  // 재조회가 실패해도 옛 값은 남는다 — 옛 금액을 말하지 않는다.
  if (!summaryQuery.isSuccess) return null;
  const { billCount, outstanding, overdueCount } = summaryQuery.data;
  if (billCount === 0) return '아직 발행된 청구가 없어요';
  if (outstanding <= 0) return '전체 기간 · 남은 회비가 없어요';
  const outstandingText = `남은 금액 ${formatWon(outstanding)}`;
  return `전체 기간 · ${overdueCount > 0 ? `연체 ${overdueCount}건 · ` : ''}${outstandingText}`;
}
