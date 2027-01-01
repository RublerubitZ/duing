'use client';

import { useSearchParams } from 'next/navigation';
import type { ReactNode } from 'react';
import {
  useAdminBankMatchingQuery,
  useAdminFederationFaqListQuery,
  useAdminFeeDashboardQuery,
  useAdminGlobalEventListQuery,
  useAdminNoticeListQuery,
  useAdminPromotionListQuery,
} from '@duing/hooks';

import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

import { formatFeeAmount } from '../fees/_lib/feeAuditLabels';
import { FEE_PERIOD_LABEL, periodCaption, readFeesQuery, resolvePeriodParams, type FeePeriodValue } from '../fees/_lib/feePeriod';
import { AdminUserCountsSummary } from '../users/_components/AdminUserKpis';
import { AdminHomeHeadlineText } from './home/AdminHomeHeadline';

/** 목록 화면의 첫 조회와 같은 인자 — 캐시를 함께 써서 요청이 늘지 않는다. */
const FIRST_PAGE = { page: 0, size: 20 } as const;

function NoticeCount() {
  const { data } = useAdminNoticeListQuery({ ...FIRST_PAGE, includeExpired: false });
  return countText('공지', data?.totalElements);
}

function FaqCount() {
  const { data } = useAdminFederationFaqListQuery(FIRST_PAGE);
  return countText('질문', data?.totalElements);
}

function EventCount() {
  const { data } = useAdminGlobalEventListQuery(FIRST_PAGE);
  return countText('이벤트', data?.totalElements);
}

function BannerCount() {
  const { data } = useAdminPromotionListQuery(FIRST_PAGE);
  return countText('배너', data?.totalElements);
}

/** 화면에서 고른 기간(주소)의 값 — 아래 카드와 같은 조회다. */
function FeeOutstanding() {
  const { period } = readFeesQuery(useSearchParams());
  const { data } = useAdminFeeDashboardQuery(resolvePeriodParams(period));
  if (!data) return null;
  const outstanding = `${feePeriodName(period)} 미수금 ${formatFeeAmount(data.totalOutstanding)}원`;
  // 서버는 청구가 없어도 0% 를 준다 — 하나도 못 걷은 것으로 읽히지 않게 뺀다.
  return data.totalBilled === 0 ? outstanding : `${outstanding} · 수납률 ${data.collectionRate ?? 0}%`;
}

function feePeriodName(period: FeePeriodValue): string {
  // 날짜를 둘 다 비운 직접 선택도 전체 금액이다.
  if (periodCaption(period) === null) return FEE_PERIOD_LABEL.ALL;
  return period.preset === 'CUSTOM' ? '고른 기간' : FEE_PERIOD_LABEL[period.preset];
}

function BankMatchingCount() {
  const { data } = useAdminBankMatchingQuery();
  // 옛 백엔드는 이 값을 주지 않는다 — 0 개라고 적지 않는다.
  return typeof data?.registeredCount === 'number' ? `자동매칭 등록 ${data.registeredCount}개 동아리` : null;
}

const countText = (label: string, count: number | undefined) =>
  count === undefined ? null : `${label} ${count.toLocaleString('ko-KR')}건`;

const SUMMARY_BY_PATH: Record<string, ReactNode> = {
  '/admin': <AdminHomeHeadlineText />,
  '/admin/weekly-briefing': '지난주에 한 일과 이번 주 일정',
  '/admin/fees': <FeeOutstanding />,
  '/admin/bank-matching': <BankMatchingCount />,
  '/admin/notices': <NoticeCount />,
  '/admin/faqs': <FaqCount />,
  '/admin/global-events': <EventCount />,
  '/admin/users': <AdminUserCountsSummary />,
  '/admin/promotions': <BannerCount />,
};

export const hasHeaderSummary = (path: string) => path in SUMMARY_BY_PATH;

/** 모바일 헤더의 한 줄 요약 — 받기 전이거나 못 받으면 빈 줄로 둔다. 데스크탑에서는 조회도 하지 않는다. */
export function AdminHeaderSummary({ path }: { path: string }) {
  const isBelowMd = useIsBelowMd();
  return isBelowMd ? SUMMARY_BY_PATH[path] : null;
}
