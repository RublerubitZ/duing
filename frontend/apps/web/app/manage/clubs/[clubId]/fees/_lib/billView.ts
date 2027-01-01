import type { BillingType, BillSearchParams, GenerateBillsPayload } from '@duing/types';

import { currentSemesterPeriod, dayBeforeSemester } from '@/app/_lib/semesterPeriod';

/** 청구 탭의 보기 — 이번 학기(기본), 전체 기간, 이전 학기 미납. */
export type BillView = 'SEMESTER' | 'ALL' | 'PAST_UNPAID';

/**
 * 보기별 청구 조회 조건. today 는 KST yyyy-MM-dd.
 * 이번 학기에 끝(to)을 두지 않는다 — 미리 발행한 다음 학기 청구도 보이고, 이전(시작 전날까지)과 합치면 모든 청구가 정확히 한쪽에 든다.
 */
export function billViewParams(view: BillView, today: string): Pick<BillSearchParams, 'from' | 'to' | 'unpaidOnly'> {
  if (view === 'SEMESTER') return { from: currentSemesterPeriod(today).from };
  if (view === 'PAST_UNPAID') return { to: dayBeforeSemester(today), unpaidOnly: true };
  return {};
}

/** 방금 발행한 청구의 귀속일 — MONTHLY 는 그달 1일, YEARLY 는 그해 3/1, 나머지는 입력한 시작일 */
export function issuedOn(billingType: BillingType, payload: GenerateBillsPayload): string {
  if (billingType === 'MONTHLY') {
    // 서버는 '2026-8' 도 받는다 — 두 자리로 맞춰야 학기 시작일과 글자로 비교할 수 있다.
    const [year, month = ''] = payload.billingPeriod.split('-');
    return `${year}-${month.padStart(2, '0')}-01`;
  }
  if (billingType === 'YEARLY') return `${payload.billingPeriod}-03-01`;
  // 시작일은 폼이 필수로 받는다 — 비면 전체 기간으로 떨어져 발행한 청구가 숨지 않는다.
  return payload.billingStartDate ?? '';
}
