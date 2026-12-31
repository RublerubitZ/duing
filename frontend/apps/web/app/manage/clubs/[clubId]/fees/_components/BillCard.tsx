import Link from 'next/link';

import { formatDateKst } from '@duing/hooks/datetime';
import type { ClubMember, FeeBill } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { feeStatusChip, formatWon } from '@/app/_lib/feeLabels';
import { toRoute } from '@/app/_lib/route';

import { billActions, billProgressPercent } from '../_lib/billActions';
import { billMemberName } from '../_lib/billMemberName';

export type BillItemProps = {
  clubId: number;
  bill: FeeBill;
  member: ClubMember | undefined;
  onCancel: () => void;
  onRecord: () => void;
  onHistory: () => void;
};

const quietActionCls =
  'inline-flex min-h-11 min-w-11 items-center justify-center rounded-md px-3 text-sm font-semibold transition-colors';

/** 모바일 청구 카드 — 남은 금액을 가장 크게 보이고, 지금 할 수 없는 버튼은 그리지 않는다. 데스크탑은 BillList 의 BillRow. */
export function BillCard({ clubId, bill, member, onCancel, onRecord, onHistory }: BillItemProps) {
  const { canRecord, canCancel, hasReceipt } = billActions(bill);
  const statusChip = feeStatusChip(bill.displayStatus);
  const { name, studentId, isFormer } = billMemberName(bill, member);

  return (
    <li className="card p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 break-keep text-[15px] font-semibold text-ink-deep [overflow-wrap:anywhere]">
          {name}
          {studentId && (
            <>
              {' '}
              <span className="text-xs font-normal text-charcoal-3">{studentId}</span>
            </>
          )}
        </p>
        <div className="flex shrink-0 gap-1.5">
          {isFormer && (
            <span className="rounded-full bg-graysoft px-2.5 py-0.5 text-xs font-medium text-charcoal-2">나간 부원</span>
          )}
          <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-medium', statusChip.badgeClass)}>
            {statusChip.label}
          </span>
        </div>
      </div>

      <div className="mt-1.5 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className={cn('text-[22px] font-bold leading-snug tabular-nums', canRecord ? 'text-ink-deep' : 'text-charcoal-2')}>
          {canRecord ? `${formatWon(bill.remainingAmount)} 남음` : formatWon(bill.amount)}
        </p>
        <p className="min-w-0 break-keep text-[13px] text-charcoal-3 [overflow-wrap:anywhere]">
          {bill.billingPeriod} · 마감 {formatDateKst(bill.dueDate)}
        </p>
      </div>

      <div aria-hidden className="mt-2 h-1.5 overflow-hidden rounded-full bg-graysoft">
        <div className="h-full rounded-full bg-sage" style={{ width: `${billProgressPercent(bill)}%` }} />
      </div>
      <p className="mt-1.5 text-[13px] text-charcoal-2">
        납부 {formatWon(bill.paidAmount)} / {formatWon(bill.amount)}
      </p>

      <div className="mt-2 flex items-center justify-end gap-1.5">
        {canCancel && (
          <button type="button" onClick={onCancel} className={cn(quietActionCls, 'text-danger hover:bg-danger/5')}>
            취소
          </button>
        )}
        {hasReceipt && (
          <Link
            href={toRoute(`/manage/clubs/${clubId}/fees/${bill.id}/receipt`)}
            className={cn(quietActionCls, 'text-charcoal-2 hover:bg-graysoft')}
          >
            영수증
          </Link>
        )}
        <button type="button" onClick={onHistory} className={cn(quietActionCls, 'text-charcoal-2 hover:bg-graysoft')}>
          내역
        </button>
        {canRecord && (
          <button type="button" onClick={onRecord} className="btn btn-secondary min-h-11 min-w-[84px] px-4 text-sm">
            납부 기록
          </button>
        )}
      </div>
    </li>
  );
}
