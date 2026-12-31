'use client';

import { useRef, useState, type RefObject } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { ApiError } from '@duing/api';
import { useRecordPaymentMutation } from '@duing/hooks';
import { todayKstDateString } from '@duing/hooks/datetime';
import { recordPaymentSchema } from '@duing/schemas';
import type { RecordPaymentInput } from '@duing/schemas';
import type { FeeBill } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { Field } from '@/app/_components/Field';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { Dialog } from '@/components/ui/dialog';

import { formatWon, paymentMethodLabel } from '@/app/_lib/feeLabels';
import { ButtonSpinner } from '@/components/loading/Spinner';

import { FeeDialogContent, FeeDialogFooter } from './FeeDialog';

type RecordPaymentDialogProps = {
  clubId: number;
  bill: FeeBill;
  memberName: string;
  headingRef?: RefObject<HTMLHeadingElement | null>;
  onClose: () => void;
};

const inputCls =
  'w-full rounded-md border px-4 py-3 text-sm outline-none transition-colors border-field placeholder:text-charcoal-3 focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink';
const errorInputCls = 'border-coral focus-visible:border-coral focus-visible:ring-coral';

// 수동 기록 가능한 납부 수단(AUTO_MATCHED 제외) — 스키마 enum 과 동일 순서.
const METHOD_OPTIONS: RecordPaymentInput['method'][] = ['CASH', 'TRANSFER', 'OTHER'];

export function RecordPaymentDialog({
  clubId,
  bill,
  memberName,
  headingRef,
  onClose,
}: RecordPaymentDialogProps) {
  const recordPayment = useRecordPaymentMutation(clubId, bill.id);
  const { addToast } = useToast();

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(recordPaymentSchema),
    defaultValues: {
      amount: bill.remainingAmount,
      method: 'CASH',
      paidAt: todayKstDateString(new Date()),
      memo: '',
    },
  });

  // 제출 동기 가드 — isSubmitting·isPending 은 렌더 값이라 같은 순간 들어온 두 번째 제출(버튼을 거치지 않는 submit)을 못 막는다(#1608).
  const isSubmittingRef = useRef(false);
  // 완납이면 누른 버튼이 없어지거나 잠긴다. 일부 납부면 버튼이 남지만, 기록한 뒤에는 늘 같은 자리(화면 제목)로 초점을 보낸다.
  const isRecordedRef = useRef(false);

  const onSubmit = (formData: RecordPaymentInput) => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    recordPayment.mutate(formData, {
      onSuccess: () => {
        isRecordedRef.current = true;
        addToast('납부를 기록했습니다.');
        onClose();
      },
      onSettled: () => {
        isSubmittingRef.current = false;
      },
    });
  };

  const submitError = recordPayment.error;
  const submitErrorMessage =
    submitError instanceof ApiError
      ? submitError.message
      : submitError instanceof Error
        ? submitError.message
        : null;

  const isPending = isSubmitting || recordPayment.isPending;

  // 숫자 칸은 만지면 글자로 바뀐다 — 글자로 맞춰 견줘야 되돌린 값이 처음 값과 같아진다.
  const fieldsSnapshot = JSON.stringify(
    watch(['amount', 'method', 'paidAt', 'memo']).map((value) => String(value ?? '')),
  );
  const [initialFieldsSnapshot] = useState(fieldsSnapshot);
  const { requestClose, closeDialogs } = useFormModalClose({
    isDirty: fieldsSnapshot !== initialFieldsSnapshot,
    isSaving: isPending,
    onClose,
    isRadixDialog: true,
  });

  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <FeeDialogContent
        title="납부 기록"
        description={<>{memberName} · {bill.billingPeriod} 청구에 납부 내역을 기록합니다.</>}
        busy={isPending}
        onCloseAutoFocus={(event) => {
          if (!isRecordedRef.current) return;
          event.preventDefault();
          headingRef?.current?.focus({ preventScroll: true });
        }}
      >

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <Field
            id="payment-amount"
            label="납부 금액"
            required
            error={errors.amount?.message}
            hint={
              <p className="mt-1 text-xs text-charcoal-3">
                남은 미납액 {formatWon(bill.remainingAmount)}
              </p>
            }
          >
            <input
              id="payment-amount"
              type="number"
              inputMode="numeric"
              {...register('amount')}
              className={cn(inputCls, errors.amount && errorInputCls)}
            />
          </Field>

          <Field id="payment-method" label="납부 수단" required error={errors.method?.message}>
            <select
              id="payment-method"
              {...register('method')}
              className={cn(inputCls, errors.method && errorInputCls)}
            >
              {METHOD_OPTIONS.map((method) => (
                <option key={method} value={method}>
                  {paymentMethodLabel(method)}
                </option>
              ))}
            </select>
          </Field>

          <Field id="payment-paid-at" label="납부일" required error={errors.paidAt?.message}>
            <input
              id="payment-paid-at"
              type="date"
              {...register('paidAt')}
              className={cn(inputCls, errors.paidAt && errorInputCls)}
            />
          </Field>

          <Field id="payment-memo" label="메모 (선택)" error={errors.memo?.message}>
            <input
              id="payment-memo"
              type="text"
              placeholder="예: 5월 현금 납부"
              {...register('memo')}
              className={cn(inputCls, errors.memo && errorInputCls)}
            />
          </Field>

          {submitErrorMessage && (
            <p role="alert" className="rounded-md bg-coral/5 px-4 py-3 text-sm text-coral-deep">{submitErrorMessage}</p>
          )}

          <FeeDialogFooter status={recordPayment.isPending ? '납부 기록 중' : null}>
            <button
              type="button"
              onClick={requestClose}
              disabled={isPending}
              className="flex-1 rounded-md border border-line py-3 text-sm font-semibold text-charcoal-2 transition-colors hover:bg-graysoft disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isPending}
              className={cn(
                'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md py-3 text-sm font-semibold text-paper transition-colors',
                'bg-ink hover:bg-ink-deep',
                isPending && 'cursor-not-allowed opacity-60',
              )}
            >
              {recordPayment.isPending && <ButtonSpinner />}기록
            </button>
          </FeeDialogFooter>
        </form>
        {closeDialogs}
      </FeeDialogContent>
    </Dialog>
  );
}
