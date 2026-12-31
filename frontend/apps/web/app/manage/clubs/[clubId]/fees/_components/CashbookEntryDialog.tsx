'use client';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { ApiError } from '@duing/api';
import { useCreateCashbookEntryMutation, useUpdateCashbookEntryMutation } from '@duing/hooks';
import { todayKstDateString } from '@duing/hooks/datetime';
import { createCashbookEntrySchema } from '@duing/schemas';
import type { CreateCashbookEntryInput } from '@duing/schemas';
import type {
  CashbookCategory,
  CashbookEntry,
  CashbookEntryType,
  CreateCashbookEntryPayload,
  UpdateCashbookEntryPayload,
} from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { Field } from '@/app/_components/Field';
import { Dialog } from '@/components/ui/dialog';
import { cashbookCategoryLabel } from '@/app/_lib/feeLabels';
import { ButtonSpinner } from '@/components/loading/Spinner';

import { FeeDialogContent, FeeDialogFooter } from './FeeDialog';

const INCOME_CODES: CashbookCategory[] = ['FEE', 'SPONSOR', 'SUBSIDY', 'OTHER'];
const EXPENSE_CODES: CashbookCategory[] = ['MT', 'DINING', 'SNACK', 'SUPPLY', 'MARKETING', 'OTHER'];

const inputCls =
  'w-full rounded-md border border-field px-4 py-3 text-sm outline-none transition-colors placeholder:text-charcoal-3 focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink';
const errorInputCls = 'border-coral focus-visible:border-coral focus-visible:ring-coral';

type CashbookEntryDialogProps = {
  clubId: number;
  // 등록 모드에서 결정되는 유형(수입/지출). 수정 모드면 entry 로 대체.
  entryType: CashbookEntryType;
  entry?: CashbookEntry;
  /** 저장에 성공하면 닫기 전에 그 거래일(yyyy-MM-dd)로 부른다. */
  onSaved?: (transactionDate: string) => void;
  onCloseAutoFocus?: (event: Event) => void;
  onClose: () => void;
};

export function CashbookEntryDialog({ clubId, entryType, entry, onSaved, onCloseAutoFocus, onClose }: CashbookEntryDialogProps) {
  const isEditMode = entry !== undefined;
  const isBankApi = entry?.source === 'BANK_API';
  const effectiveType: CashbookEntryType = isEditMode ? entry.entryType : entryType;
  const codes = effectiveType === 'INCOME' ? INCOME_CODES : EXPENSE_CODES;

  const createEntry = useCreateCashbookEntryMutation(clubId);
  const updateEntry = useUpdateCashbookEntryMutation(clubId);
  const activeMutation = isEditMode ? updateEntry : createEntry;

  const {
    register,
    handleSubmit,
    watch,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createCashbookEntrySchema),
    defaultValues: entry
      ? {
          entryType: entry.entryType,
          categoryCode: entry.categoryCode,
          customCategory: entry.customCategory ?? undefined,
          amount: entry.amount,
          description: entry.description,
          transactionDate: entry.transactionDate,
          memo: entry.memo ?? undefined,
        }
      : {
          entryType,
          categoryCode: codes[0],
          customCategory: undefined,
          amount: 0,
          description: '',
          transactionDate: todayKstDateString(new Date()),
          memo: undefined,
        },
  });

  const watchedCategory = watch('categoryCode');

  // 숫자 칸은 만지면 글자로 바뀐다 — 글자로 맞춰 견줘야 되돌린 값이 처음 값과 같아진다.
  const fieldsSnapshot = JSON.stringify(
    watch(['categoryCode', 'customCategory', 'amount', 'description', 'transactionDate', 'memo']).map((value) =>
      String(value ?? ''),
    ),
  );
  const [initialFieldsSnapshot] = useState(fieldsSnapshot);
  const { requestClose, closeDialogs } = useFormModalClose({
    isDirty: fieldsSnapshot !== initialFieldsSnapshot,
    isSaving: isSubmitting || activeMutation.isPending,
    onClose,
    isRadixDialog: true,
  });

  // 제출 동기 가드 — isSubmitting·isPending 은 렌더 값이라 같은 순간 들어온 두 번째 제출(버튼을 거치지 않는 submit)을 못 막는다(#1608).
  const isSubmittingRef = useRef(false);
  const releaseSubmit = () => {
    isSubmittingRef.current = false;
  };

  const onSubmit = (formData: CreateCashbookEntryInput) => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    const onSuccess = () => {
      onSaved?.(formData.transactionDate);
      onClose();
    };
    const customCategory =
      formData.categoryCode === 'OTHER' && formData.customCategory
        ? formData.customCategory
        : undefined;
    if (isEditMode) {
      const payload: UpdateCashbookEntryPayload = { categoryCode: formData.categoryCode, customCategory };
      if (!isBankApi) {
        payload.amount = formData.amount;
        payload.description = formData.description.trim();
        payload.transactionDate = formData.transactionDate;
      }
      payload.memo = formData.memo?.trim() || undefined;
      updateEntry.mutate({ entryId: entry.id, payload }, { onSuccess, onSettled: releaseSubmit });
      return;
    }
    const payload: CreateCashbookEntryPayload = {
      entryType: effectiveType,
      categoryCode: formData.categoryCode,
      customCategory,
      amount: formData.amount,
      description: formData.description.trim(),
      transactionDate: formData.transactionDate,
      memo: formData.memo?.trim() || undefined,
    };
    createEntry.mutate(payload, { onSuccess, onSettled: releaseSubmit });
  };

  const submitError = activeMutation.error;
  const submitErrorMessage = submitError instanceof ApiError ? submitError.message : null;

  return (
    <Dialog open onOpenChange={(open) => { if (!open) requestClose(); }}>
      <FeeDialogContent
        title={isEditMode ? '장부 항목 수정' : effectiveType === 'INCOME' ? '수입 등록' : '지출 등록'}
        description={
          isBankApi
            ? 'BANK 자동 생성 항목은 카테고리·메모만 수정할 수 있습니다.'
            : '카테고리·금액·설명·거래일을 입력하세요.'
        }
        busy={isSubmitting || activeMutation.isPending}
        onCloseAutoFocus={onCloseAutoFocus}
      >

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <input type="hidden" {...register('entryType')} />

          <Field id="cb-category" label="카테고리" error={errors.categoryCode?.message}>
            <select id="cb-category" {...register('categoryCode')} className={cn(inputCls, errors.categoryCode && errorInputCls)}>
              {codes.map((code) => (
                <option key={code} value={code}>{cashbookCategoryLabel(code)}</option>
              ))}
            </select>
          </Field>

          {watchedCategory === 'OTHER' && (
            <Field id="cb-custom" label="직접입력" error={errors.customCategory?.message}>
              <input id="cb-custom" type="text" placeholder="예: 현수막 제작" {...register('customCategory')} className={cn(inputCls, errors.customCategory && errorInputCls)} />
            </Field>
          )}

          <Field id="cb-amount" label="금액(원)" error={errors.amount?.message}>
            <input id="cb-amount" type="number" inputMode="numeric" min={1} step={1} {...register('amount')} disabled={isBankApi} className={cn(inputCls, errors.amount && errorInputCls, isBankApi && 'bg-graysoft text-charcoal-3')} />
          </Field>

          <Field id="cb-desc" label="설명" error={errors.description?.message}>
            <input id="cb-desc" type="text" placeholder="예: MT 버스비" {...register('description')} disabled={isBankApi} className={cn(inputCls, errors.description && errorInputCls, isBankApi && 'bg-graysoft text-charcoal-3')} />
          </Field>

          <Field id="cb-date" label="거래일" error={errors.transactionDate?.message}>
            <input id="cb-date" type="date" {...register('transactionDate')} disabled={isBankApi} className={cn(inputCls, errors.transactionDate && errorInputCls, isBankApi && 'bg-graysoft text-charcoal-3')} />
          </Field>

          <Field id="cb-memo" label="메모(선택)" error={errors.memo?.message}>
            <input id="cb-memo" type="text" {...register('memo')} className={inputCls} />
          </Field>

          {submitErrorMessage && (
            <p role="alert" className="rounded-md bg-coral/5 px-4 py-3 text-sm text-coral-deep">{submitErrorMessage}</p>
          )}

          <FeeDialogFooter status={activeMutation.isPending ? '장부 항목 저장 중' : null}>
            <button type="button" onClick={requestClose} disabled={isSubmitting || activeMutation.isPending} className="flex-1 rounded-md border border-line py-3 text-sm font-semibold text-charcoal-2 transition-colors hover:bg-graysoft disabled:opacity-50">취소</button>
            <button type="submit" disabled={isSubmitting || activeMutation.isPending} className={cn('inline-flex flex-1 items-center justify-center gap-1.5 rounded-md py-3 text-sm font-semibold text-paper transition-colors bg-ink hover:bg-ink-deep', (isSubmitting || activeMutation.isPending) && 'cursor-not-allowed opacity-60')}>
              {activeMutation.isPending && <ButtonSpinner />}
              {isEditMode ? '수정' : '등록'}
            </button>
          </FeeDialogFooter>
        </form>
        {closeDialogs}
      </FeeDialogContent>
    </Dialog>
  );
}
