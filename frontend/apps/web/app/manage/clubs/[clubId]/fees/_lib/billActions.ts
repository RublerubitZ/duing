import type { FeeBill } from '@duing/types';

/** 청구 한 건에 지금 할 수 있는 일 — 저장 status 를 본다(표기 축 displayStatus 는 배지에만 쓴다). */
export const billActions = (bill: FeeBill) => {
  const isCancelled = bill.status === 'CANCELLED';
  // 활성 납부가 있는 청구는 취소 불가(백엔드 409) — 납부를 먼저 정정해야 한다.
  const hasPayments = bill.paidAmount > 0;
  return {
    isCancelled,
    hasPayments,
    // 이미 완납(remainingAmount<=0)이거나 취소된 청구는 추가 납부 기록 불가(백엔드 400).
    canRecord: !isCancelled && bill.remainingAmount > 0,
    canCancel: !isCancelled && !hasPayments,
    hasReceipt: hasPayments && !isCancelled,
  };
};

/** 납부 진행률(%) — paidAmount / amount(0 나눔 방지), 0~100 으로 클램프. */
export const billProgressPercent = (bill: FeeBill) =>
  bill.amount > 0 ? Math.min(100, Math.max(0, (bill.paidAmount / bill.amount) * 100)) : 0;
