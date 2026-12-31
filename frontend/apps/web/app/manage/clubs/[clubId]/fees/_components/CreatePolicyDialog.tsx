'use client';

import { useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { ApiError } from '@duing/api';
import { useCreateFeePolicyMutation, useUpdateFeePolicyMutation } from '@duing/hooks';
import { createFeePolicySchema } from '@duing/schemas';
import type { CreateFeePolicyInput } from '@duing/schemas';
import type {
  BillingType,
  CreateFeePolicyPayload,
  FeePolicy,
  UpdateFeePolicyPayload,
} from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { Field } from '@/app/_components/Field';
import { Dialog } from '@/components/ui/dialog';

import { billingTypeLabel } from '@/app/_lib/feeLabels';
import { ButtonSpinner } from '@/components/loading/Spinner';

import { FeeDialogContent, FeeDialogFooter } from './FeeDialog';

type CreatePolicyDialogProps = {
  clubId: number;
  // 수정 모드일 때 대상 정책. 미지정이면 생성 모드.
  policy?: FeePolicy;
  onClose: () => void;
};

const BILLING_TYPE_OPTIONS: BillingType[] = ['MONTHLY', 'SEMESTER', 'YEARLY', 'ONE_TIME'];

const inputCls =
  'w-full rounded-md border px-4 py-3 text-sm outline-none transition-colors border-field placeholder:text-charcoal-3 focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink';
const errorInputCls = 'border-coral focus-visible:border-coral focus-visible:ring-coral';

export function CreatePolicyDialog({ clubId, policy, onClose }: CreatePolicyDialogProps) {
  const isEditMode = policy !== undefined;
  const createPolicy = useCreateFeePolicyMutation(clubId);
  const updatePolicy = useUpdateFeePolicyMutation(clubId);
  const activeMutation = isEditMode ? updatePolicy : createPolicy;

  const {
    register,
    handleSubmit,
    watch,
    setValue,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(createFeePolicySchema),
    defaultValues: policy
      ? {
          name: policy.name,
          amount: policy.amount,
          billingType: policy.billingType,
          targetType: policy.targetType,
          autoIssue: policy.autoIssue,
          issueDay: policy.issueDay ?? undefined,
          dueDay: policy.dueDay ?? undefined,
        }
      : {
          name: '',
          // 0원 정책은 서버가 거부하므로 빈 칸으로 시작해 금액 입력을 요구한다.
          amount: undefined,
          billingType: 'MONTHLY',
          targetType: 'ALL_MEMBERS',
          autoIssue: false,
          issueDay: undefined,
          dueDay: undefined,
        },
  });

  // 자동발행은 전체 부원 MONTHLY 정책만. 생성 모드는 선택 중인 값, 수정 모드는 (잠긴) 기존 값을 본다.
  const watchedBillingType = watch('billingType');
  const watchedAutoIssue = watch('autoIssue');
  const watchedTargetType = watch('targetType');
  const effectiveBillingType = isEditMode ? policy.billingType : watchedBillingType;
  const effectiveTargetType = isEditMode ? policy.targetType : watchedTargetType;
  const showAutoIssue = effectiveBillingType === 'MONTHLY' && effectiveTargetType === 'ALL_MEMBERS';

  // 숫자 칸은 만지면 글자로 바뀐다 — 글자로 맞춰 견줘야 되돌린 값이 처음 값과 같아진다.
  const fieldsSnapshot = JSON.stringify(
    watch(['name', 'amount', 'billingType', 'targetType', 'autoIssue', 'issueDay', 'dueDay']).map((value) =>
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

  const onSubmit = (formData: CreateFeePolicyInput) => {
    if (isSubmittingRef.current) return;
    isSubmittingRef.current = true;
    if (isEditMode) {
      // billingType 은 수정 모드에서 읽기 전용이므로 와이어에 싣지 않는다(보수적 잠금).
      // autoIssue=true 면 백엔드 검증을 위해 issueDay/dueDay 를 항상 함께 보낸다.
      const payload: UpdateFeePolicyPayload = {
        name: formData.name.trim(),
        amount: formData.amount,
        autoIssue: formData.autoIssue,
      };
      if (formData.autoIssue) {
        payload.issueDay = formData.issueDay;
        payload.dueDay = formData.dueDay;
      }
      updatePolicy.mutate({ policyId: policy.id, payload }, { onSuccess: onClose, onSettled: releaseSubmit });
      return;
    }
    const payload: CreateFeePolicyPayload = {
      name: formData.name.trim(),
      amount: formData.amount,
      billingType: formData.billingType,
      targetType: formData.targetType,
      autoIssue: formData.autoIssue,
    };
    if (formData.autoIssue) {
      payload.issueDay = formData.issueDay;
      payload.dueDay = formData.dueDay;
    }
    createPolicy.mutate(payload, { onSuccess: onClose, onSettled: releaseSubmit });
  };

  const submitError = activeMutation.error;
  const submitErrorMessage =
    submitError instanceof ApiError
      ? submitError.message
      : submitError instanceof Error
        ? submitError.message
        : null;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) requestClose();
      }}
    >
      <FeeDialogContent
        title={isEditMode ? '회비 정책 수정' : '회비 정책 추가'}
        description={isEditMode ? '정책 이름과 금액을 수정할 수 있습니다.' : '회비 정책의 이름·금액·유형을 입력하세요.'}
        busy={isSubmitting || activeMutation.isPending}
      >

        <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
          <Field id="policy-name" label="정책 이름" required error={errors.name?.message}>
            <input
              id="policy-name"
              type="text"
              placeholder="예: 2026 상반기 월 회비"
              {...register('name')}
              className={cn(inputCls, errors.name && errorInputCls)}
            />
          </Field>

          <Field
            id="policy-amount"
            label="금액(원)"
            required
            error={errors.amount?.message}
            hint={
              isEditMode && (
                <p className="mt-1 text-xs text-charcoal-3">기존 발행 청구액은 바뀌지 않습니다.</p>
              )
            }
          >
            <input
              id="policy-amount"
              type="number"
              inputMode="numeric"
              min={1}
              step={1}
              placeholder="10000"
              {...register('amount')}
              className={cn(inputCls, errors.amount && errorInputCls)}
            />
          </Field>

          <div>
            <span className="mb-1.5 block text-sm font-semibold text-ink">회비 유형</span>
            {isEditMode ? (
              <p
                className="rounded-md border border-line bg-graysoft px-4 py-3 text-sm text-charcoal-2"
                aria-readonly="true"
              >
                {billingTypeLabel(policy.billingType)}
                <span className="ml-2 text-xs text-charcoal-3">
                  (유형은 변경할 수 없습니다. 변경하려면 새 정책을 만드세요.)
                </span>
              </p>
            ) : (
              <select
                id="policy-billing-type"
                aria-label="회비 유형"
                {...register('billingType', {
                  onChange: (event) => {
                    if (event.target.value !== 'MONTHLY') {
                      setValue('autoIssue', false);
                      setValue('issueDay', undefined);
                      setValue('dueDay', undefined);
                    }
                  },
                })}
                aria-invalid={errors.billingType ? true : undefined}
                aria-describedby={errors.billingType ? 'policy-billing-type-error' : undefined}
                className={cn(inputCls, errors.billingType && errorInputCls)}
              >
                {BILLING_TYPE_OPTIONS.map((option) => (
                  <option key={option} value={option}>
                    {billingTypeLabel(option)}
                  </option>
                ))}
              </select>
            )}
            {errors.billingType && (
              <p id="policy-billing-type-error" className="mt-1 text-xs text-coral-deep">
                {errors.billingType.message}
              </p>
            )}
          </div>

          <div>
            <span className="mb-1.5 block text-sm font-semibold text-ink">청구 대상</span>
            {isEditMode ? (
              <p
                className="rounded-md border border-line bg-graysoft px-4 py-3 text-sm text-charcoal-2"
                aria-readonly="true"
              >
                {policy.targetType === 'SELECTED_MEMBERS' ? '특정 부원' : '전체 부원'}
                <span className="ml-2 text-xs text-charcoal-3">
                  (청구 대상은 변경할 수 없습니다. 변경하려면 새 정책을 만드세요.)
                </span>
              </p>
            ) : (
              <div className="flex gap-2">
                <label className="flex flex-1 cursor-pointer items-center gap-2 rounded-md border border-line px-4 py-3 text-sm">
                  <input
                    type="radio"
                    value="ALL_MEMBERS"
                    {...register('targetType', {
                      onChange: () => {
                        setValue('autoIssue', false);
                        setValue('issueDay', undefined);
                        setValue('dueDay', undefined);
                      },
                    })}
                    className="accent-ink"
                  />
                  전체 부원
                </label>
                <label className="flex flex-1 cursor-pointer items-center gap-2 rounded-md border border-line px-4 py-3 text-sm">
                  <input
                    type="radio"
                    value="SELECTED_MEMBERS"
                    {...register('targetType', {
                      onChange: () => {
                        setValue('autoIssue', false);
                        setValue('issueDay', undefined);
                        setValue('dueDay', undefined);
                      },
                    })}
                    className="accent-ink"
                  />
                  특정 부원
                </label>
              </div>
            )}
            <p className="mt-1 text-xs text-charcoal-3">
              특정 부원은 발행할 때마다 대상 부원을 선택합니다(MT·행사 참가비 등).
            </p>
            {errors.targetType && <p className="mt-1 text-xs text-coral-deep">{errors.targetType.message}</p>}
          </div>

          {showAutoIssue && (
            <div className="rounded-md border border-line p-3">
              <label className="flex items-center gap-2 text-sm font-semibold text-ink max-md:-my-2 max-md:min-h-11">
                <input
                  type="checkbox"
                  {...register('autoIssue')}
                  aria-invalid={errors.autoIssue ? true : undefined}
                  aria-describedby={errors.autoIssue ? 'policy-auto-issue-error' : undefined}
                  className="h-4 w-4 accent-ink"
                />
                매월 자동 발행
              </label>
              <p className="mt-1 text-xs text-charcoal-3">
                매월 발행일이 되면 활성 부원에게 이 정책의 청구를 자동으로 발행합니다.
              </p>
              {watchedAutoIssue && (
                <div className="mt-3 grid grid-cols-2 gap-3">
                  <Field
                    id="policy-issue-day"
                    label="발행일(1~28)"
                    labelClassName="mb-1 block text-xs font-semibold text-charcoal-2"
                    error={errors.issueDay?.message}
                  >
                    <input
                      id="policy-issue-day"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={28}
                      placeholder="5"
                      {...register('issueDay')}
                      className={cn(inputCls, errors.issueDay && errorInputCls)}
                    />
                  </Field>
                  <Field
                    id="policy-due-day"
                    label="마감일(1~28)"
                    labelClassName="mb-1 block text-xs font-semibold text-charcoal-2"
                    error={errors.dueDay?.message}
                  >
                    <input
                      id="policy-due-day"
                      type="number"
                      inputMode="numeric"
                      min={1}
                      max={28}
                      placeholder="20"
                      {...register('dueDay')}
                      className={cn(inputCls, errors.dueDay && errorInputCls)}
                    />
                  </Field>
                </div>
              )}
              {errors.autoIssue && (
                <p id="policy-auto-issue-error" className="mt-1 text-xs text-coral-deep">
                  {errors.autoIssue.message}
                </p>
              )}
            </div>
          )}

          {submitErrorMessage && (
            <p role="alert" className="rounded-md bg-coral/5 px-4 py-3 text-sm text-coral-deep">{submitErrorMessage}</p>
          )}

          <FeeDialogFooter status={activeMutation.isPending ? '회비 정책 저장 중' : null}>
            <button
              type="button"
              onClick={requestClose}
              disabled={isSubmitting || activeMutation.isPending}
              className="flex-1 rounded-md border border-line py-3 text-sm font-semibold text-charcoal-2 transition-colors hover:bg-graysoft disabled:opacity-50"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSubmitting || activeMutation.isPending}
              className={cn(
                'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md py-3 text-sm font-semibold text-paper transition-colors',
                'bg-ink hover:bg-ink-deep',
                (isSubmitting || activeMutation.isPending) && 'cursor-not-allowed opacity-60',
              )}
            >
              {activeMutation.isPending && <ButtonSpinner />}
              {isEditMode ? '수정' : '추가'}
            </button>
          </FeeDialogFooter>
        </form>
        {closeDialogs}
      </FeeDialogContent>
    </Dialog>
  );
}
