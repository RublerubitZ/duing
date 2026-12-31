'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';

import { formatDateKst, useBillPaymentsQuery, useVoidPaymentMutation } from '@duing/hooks';
import type { FeeBill, Payment } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { ConfirmDialog } from '@/app/_components/ConfirmDialog';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { Dialog } from '@/components/ui/dialog';

import { formatWon, paymentMethodLabel } from '@/app/_lib/feeLabels';
import { LoadingGate } from '@/components/loading/LoadingGate';

import { FeeDialogContent } from './FeeDialog';

type PaymentHistoryProps = {
  clubId: number;
  bill: FeeBill;
  memberName: string;
  onClose: () => void;
};

export function PaymentHistory({ clubId, bill, memberName, onClose }: PaymentHistoryProps) {
  const paymentsQuery = useBillPaymentsQuery(clubId, bill.id);
  const payments = paymentsQuery.data;
  const [voidTarget, setVoidTarget] = useState<Payment | null>(null);
  // 무효화 요청은 확인 컴포넌트가 들고 있어 pending 이 여기 스코프에 없다 — 전송 중 ESC·바깥
  // 클릭으로 내역 다이얼로그째 닫히는 것을 막으려면 DialogContent 계층으로 올려야 한다.
  const [voiding, setVoiding] = useState(false);
  const titleRef = useRef<HTMLSpanElement>(null);
  const loadFailure = useLoadFailure(paymentsQuery, titleRef);

  return (
    <Dialog open onOpenChange={(open) => !open && !voiding && onClose()}>
      <FeeDialogContent
        title={
          <span ref={titleRef} tabIndex={-1} className="outline-none">
            납부 내역 · {memberName}
          </span>
        }
        description={<>{bill.billingPeriod} 청구의 납부 기록입니다. 취소된 기록도 함께 표시됩니다.</>}
        busy={voiding}
      >

        {loadFailure.isShown ? (
          <ListLoadError message="납부 내역을 불러오지 못했어요." onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} />
        ) : !payments ? (
          <LoadingGate label="납부 내역 불러오는 중" className="min-h-0 py-8" />
        ) : payments.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center">
            <p className="text-sm text-charcoal-2">기록된 납부가 없습니다.</p>
          </div>
        ) : (
          <ul className="space-y-2">
            {payments.map((payment) => (
              <PaymentRow
                key={payment.id}
                payment={payment}
                onVoid={() => setVoidTarget(payment)}
              />
            ))}
          </ul>
        )}

        {/* 확인 창은 내역 창(DialogContent) 안에 둔다 — 바깥에 두면 확인 창을 누른 것이 내역 창의 바깥 누름이 될 수 있다. */}
        {voidTarget && (
          <VoidPaymentConfirm
            clubId={clubId}
            billId={bill.id}
            payment={voidTarget}
            titleRef={titleRef}
            onClose={() => setVoidTarget(null)}
            onVoidingChange={setVoiding}
          />
        )}
      </FeeDialogContent>
    </Dialog>
  );
}

type PaymentRowProps = {
  payment: Payment;
  onVoid: () => void;
};

function PaymentRow({ payment, onVoid }: PaymentRowProps) {
  const isVoided = payment.status === 'VOIDED';

  return (
    <li className="flex items-center justify-between gap-4 rounded-xl border border-line px-4 py-3 max-md:rounded-lg">
      <div className="min-w-0">
        <div className="flex items-center gap-2">
          <p
            className={cn(
              'truncate text-sm font-semibold',
              isVoided ? 'text-charcoal-3 line-through' : 'text-ink',
            )}
          >
            {formatWon(payment.amount)}
          </p>
          {isVoided && (
            <span className="shrink-0 rounded-full bg-graysoft px-2 py-0.5 text-[11px] font-medium text-charcoal-3">
              취소됨
            </span>
          )}
        </div>
        <p
          className={cn(
            'mt-0.5 text-xs',
            isVoided ? 'text-charcoal-3 line-through' : 'text-charcoal-3',
          )}
        >
          {paymentMethodLabel(payment.method)} · 납부일 {formatDateKst(payment.paidAt)}
        </p>
        {isVoided && payment.voidReason && (
          <p className="mt-0.5 text-xs text-charcoal-2">사유: {payment.voidReason}</p>
        )}
      </div>

      <div className="flex shrink-0 items-center gap-1.5">
        {!isVoided && (
          <button
            type="button"
            onClick={onVoid}
            className="rounded-md border border-line px-3 py-1.5 text-xs font-semibold text-danger transition-colors hover:bg-danger/5 max-md:min-h-11 max-md:min-w-11"
          >
            취소
          </button>
        )}
      </div>
    </li>
  );
}

type VoidPaymentConfirmProps = {
  clubId: number;
  billId: number;
  payment: Payment;
  /** 요청을 보낸 뒤 포커스를 받을 내역 창 제목. */
  titleRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onVoidingChange: (voiding: boolean) => void;
};

function VoidPaymentConfirm({
  clubId,
  billId,
  payment,
  titleRef,
  onClose,
  onVoidingChange,
}: VoidPaymentConfirmProps) {
  const voidPayment = useVoidPaymentMutation(clubId, billId);
  const { addToast } = useToast();
  const [reason, setReason] = useState('');
  // 다시 보낼 때 비운다 — 곧바로 또 실패하면(오프라인 등) 뮤테이션의 error 는 그대로라, 누른 결과가 보이지도 들리지도 않는다.
  const [voidError, setVoidError] = useState<string | null>(null);
  // 보낸 뒤 닫히면 누른 버튼은 곧 없어지거나 잠긴다 — 초점을 내역 창 제목으로 보낸다.
  const isRequestedRef = useRef(false);

  // 전송 중임을 부모(DialogContent)에 알린다. 언마운트 해제가 없으면 확인 UI 가 사라진 뒤에도
  // 내역 다이얼로그가 잠긴 채로 남는다 — 정리를 반드시 함께 둔다.
  const voiding = voidPayment.isPending;
  useEffect(() => {
    onVoidingChange(voiding);
    return () => onVoidingChange(false);
  }, [voiding, onVoidingChange]);

  const { requestClose, closeDialogs } = useFormModalClose({
    isDirty: reason.trim() !== '',
    isSaving: voiding,
    onClose,
    isRadixDialog: true,
  });

  const confirmVoid = () => {
    isRequestedRef.current = true;
    setVoidError(null);
    const trimmedReason = reason.trim();
    voidPayment.mutate(
      { paymentId: payment.id, reason: trimmedReason ? trimmedReason : undefined },
      {
        onSuccess: () => {
          addToast('납부 기록을 취소했습니다.');
          onClose();
        },
        // 실패하면 닫지 않는다 — 적던 사유를 남기고 까닭은 창 안에 보인다(errorMessage). 누른 버튼도 그대로라 닫으면 거기로 돌아간다.
        onError: (error) => {
          isRequestedRef.current = false;
          setVoidError(error.message);
        },
      },
    );
  };

  return (
    <>
      <ConfirmDialog
        open
        title="납부 기록 취소"
        description={
          <>
            <span className="font-medium text-ink">{formatWon(payment.amount)}</span> 납부 기록을
            취소할까요? 취소하면 청구 잔액과 수납 현황이 다시 계산됩니다.
          </>
        }
        confirmLabel="기록 취소"
        cancelLabel="닫기"
        isPending={voidPayment.isPending}
        busyLabel="납부 기록 취소 중"
        errorMessage={voidError}
        // 사유 칸이 첫 초점을 받으면 모바일에서 키보드가 곧바로 올라와 버튼을 가릴 수 있다 — 창이 받는다.
        onOpenAutoFocus={(event) => {
          event.preventDefault();
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus();
        }}
        onCloseAutoFocus={(event) => {
          if (!isRequestedRef.current) return;
          event.preventDefault();
          titleRef.current?.focus({ preventScroll: true });
        }}
        onConfirm={confirmVoid}
        onCancel={requestClose}
      >
        <div>
          <label htmlFor="void-reason" className="mb-1.5 block text-sm font-semibold text-ink">
            취소 사유 (선택)
          </label>
          <input
            id="void-reason"
            type="text"
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            placeholder="예: 중복 기록"
            className="w-full rounded-md border border-field px-4 py-2.5 text-sm outline-none transition-colors placeholder:text-charcoal-3 focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink max-md:min-h-11"
          />
        </div>
      </ConfirmDialog>
      {closeDialogs}
    </>
  );
}
