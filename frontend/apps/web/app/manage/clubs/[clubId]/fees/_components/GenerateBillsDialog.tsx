'use client';

import { useEffect, useRef, useState, type RefObject } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

import { ApiError } from '@duing/api';
import {
  useClubFeePoliciesQuery,
  useClubMembersQuery,
  useGenerateBillsMutation,
} from '@duing/hooks';
import { generateBillsSchema, toGenerateBillsPayload } from '@duing/schemas';
import type { GenerateBillsInput } from '@duing/schemas';
import type { FeePolicy, GenerateBillsPayload } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { Field } from '@/app/_components/Field';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { Dialog } from '@/components/ui/dialog';

import { billingTypeLabel } from '@/app/_lib/feeLabels';
import { ButtonSpinner, Spinner } from '@/components/loading/Spinner';

import { issuedOn } from '../_lib/billView';
import { FeeDialogContent, FeeDialogFooter } from './FeeDialog';

type GenerateBillsDialogProps = {
  clubId: number;
  onClose: () => void;
  /** 발행에 성공하면 그 청구의 귀속일(yyyy-MM-dd)로 부른다. */
  onIssued?: (date: string) => void;
  /** 닫힌 뒤 포커스를 받을 버튼 — 첫 발행이면 창을 연 버튼이 빈 안내와 함께 사라지고 다른 자리에 새로 그려진다. */
  returnFocusRef?: RefObject<HTMLButtonElement | null>;
};

const inputCls =
  'w-full rounded-md border px-4 py-3 text-sm outline-none transition-colors border-field placeholder:text-charcoal-3 focus-visible:border-ink focus-visible:ring-1 focus-visible:ring-ink';
const errorInputCls = 'border-coral focus-visible:border-coral focus-visible:ring-coral';

export function GenerateBillsDialog({ clubId, onClose, onIssued, returnFocusRef }: GenerateBillsDialogProps) {
  const policiesQuery = useClubFeePoliciesQuery(clubId);
  const policies = policiesQuery.data;
  const titleRef = useRef<HTMLSpanElement>(null);
  const policiesFailure = useLoadFailure(policiesQuery, titleRef);
  const [selectedPolicy, setSelectedPolicy] = useState<FeePolicy | null>(null);
  // 발행 요청은 자식 폼이 들고 있어 pending 이 여기 스코프에 없다 — 전송 중 ESC·바깥 클릭을
  // 막으려면 DialogContent 가 있는 이 계층으로 올려야 한다.
  const [submitting, setSubmitting] = useState(false);
  // 입력칸은 정책을 골라야 나오고 고른 정책은 비울 수 없다 — 정책을 골랐으면 적은 것이 있는 것이다.
  const { requestClose, closeDialogs } = useFormModalClose({
    isDirty: selectedPolicy !== null,
    isSaving: submitting,
    onClose,
    isRadixDialog: true,
  });

  const activePolicies = (policies ?? []).filter((policy) => policy.active);

  return (
    <Dialog open onOpenChange={(open) => !open && requestClose()}>
      <FeeDialogContent
        title={<span ref={titleRef} tabIndex={-1} className="outline-none">회비 청구 발행</span>}
        description="정책을 선택하고 회차·기간을 입력해 청구서를 발행합니다. 특정 부원 정책은 대상 부원을 선택합니다."
        busy={submitting}
        onCloseAutoFocus={(event) => {
          if (!returnFocusRef?.current) return;
          event.preventDefault();
          returnFocusRef.current.focus({ preventScroll: true });
        }}
      >

        <div className="space-y-4">
          <div>
            <label htmlFor="generate-policy" className="mb-1.5 block text-sm font-semibold text-ink">
              회비 정책 <span className="text-coral-deep">*</span>
            </label>
            {policiesFailure.isShown ? (
              <ListLoadError
                message="회비 정책을 불러오지 못했어요."
                onRetry={policiesFailure.retry}
                isRetrying={policiesFailure.isRetrying}
              />
            ) : policies === undefined ? (
              <div role="status" aria-label="정책 불러오는 중" className="delayed-show">
                <Spinner size={16} className="text-charcoal-3" />
              </div>
            ) : activePolicies.length === 0 ? (
              <p className="rounded-md border border-dashed border-line px-4 py-3 text-sm text-charcoal-2">
                발행할 수 있는 활성 정책이 없습니다. 먼저 정책 탭에서 정책을 만들거나 활성화하세요.
              </p>
            ) : (
              <select
                id="generate-policy"
                aria-label="회비 정책 선택"
                value={selectedPolicy?.id ?? ''}
                onChange={(event) => {
                  const nextId = Number(event.target.value);
                  setSelectedPolicy(
                    activePolicies.find((policy) => policy.id === nextId) ?? null,
                  );
                }}
                // 전송 중 정책을 바꾸면 아래 폼이 리마운트되면서 전송 상태가 조기 해제돼
                // 닫힘 가드가 풀린다 — 요청이 끝날 때까지 선택을 잠근다.
                disabled={submitting}
                className={inputCls}
              >
                <option value="" disabled>
                  정책을 선택하세요
                </option>
                {activePolicies.map((policy) => (
                  <option key={policy.id} value={policy.id}>
                    {policy.name} ({billingTypeLabel(policy.billingType)})
                  </option>
                ))}
              </select>
            )}
          </div>

          {selectedPolicy && (
            // key 로 정책 변경 시 폼을 리마운트해 billingType 분기·기본값을 새로 잡는다.
            <GenerateBillsForm
              key={selectedPolicy.id}
              clubId={clubId}
              policy={selectedPolicy}
              titleRef={titleRef}
              onClose={onClose}
              onIssued={onIssued}
              onCancel={requestClose}
              onSubmittingChange={setSubmitting}
            />
          )}
        </div>
        {closeDialogs}
      </FeeDialogContent>
    </Dialog>
  );
}

type GenerateBillsFormProps = {
  clubId: number;
  policy: FeePolicy;
  /** 부원 명단 다시 시도가 성공하면 포커스를 받을 창 제목. */
  titleRef: RefObject<HTMLElement | null>;
  /** 발행에 성공해 닫을 때. 취소는 onCancel 이다. */
  onClose: () => void;
  onIssued?: (date: string) => void;
  onCancel: () => void;
  onSubmittingChange: (submitting: boolean) => void;
};

function GenerateBillsForm({ clubId, policy, titleRef, onClose, onIssued, onCancel, onSubmittingChange }: GenerateBillsFormProps) {
  const generateBills = useGenerateBillsMutation(clubId);
  const { addToast } = useToast();

  const isSelected = policy.targetType === 'SELECTED_MEMBERS';
  const membersQuery = useClubMembersQuery(isSelected ? clubId : undefined);
  const members = membersQuery.data;
  const membersFailure = useLoadFailure(membersQuery, titleRef);
  const [selectedUserIds, setSelectedUserIds] = useState<number[]>([]);
  const [memberError, setMemberError] = useState<string | null>(null);

  const toggleMember = (userId: number) => {
    setMemberError(null);
    setSelectedUserIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
    );
  };

  // discriminant(billingType)는 사용자 입력이 아니라 선택 정책의 유형으로 고정한다.
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<GenerateBillsInput>({
    resolver: zodResolver(generateBillsSchema),
    defaultValues: defaultValuesFor(policy.billingType),
  });

  // 전송 중임을 부모(DialogContent)에 알려 ESC·바깥 클릭 닫기를 막는다.
  // 언마운트 해제가 없으면 폼이 사라진 뒤에도 부모가 잠긴 채로 남는다 — 정리를 반드시 함께 둔다.
  const submitting = isSubmitting || generateBills.isPending;
  useEffect(() => {
    onSubmittingChange(submitting);
    return () => onSubmittingChange(false);
  }, [submitting, onSubmittingChange]);

  const onSubmit = (formData: GenerateBillsInput) => {
    if (isSelected && selectedUserIds.length === 0) {
      setMemberError('청구할 부원을 1명 이상 선택해 주세요.');
      return;
    }
    const payload: GenerateBillsPayload = {
      ...toGenerateBillsPayload(formData),
      ...(isSelected ? { memberIds: selectedUserIds } : {}),
    };
    generateBills.mutate(
      { policyId: policy.id, payload },
      {
        onSuccess: (result) => {
          // created=0 이어도(동시 발행) 훅이 청구 목록을 무효화하므로 응답값만으로 성공 안내만 한다(§9).
          // ALL_MEMBERS 는 skippedUserIds 를 열거하지 않고 skipped 카운트(이미 발행된 회원 수)만 내려준다.
          // SELECTED_MEMBERS 는 제외된 회원 id 를 그대로 보여준다.
          const skippedNote = isSelected
            ? result.skippedUserIds.length > 0
              ? ` · 제외 ${result.skippedUserIds.length}`
              : ''
            : result.skipped > 0
              ? ` · 기존 ${result.skipped}`
              : '';
          addToast(`발행 완료 (신규 ${result.created}${skippedNote})`);
          onIssued?.(issuedOn(policy.billingType, payload));
          onClose();
        },
      },
    );
  };

  const submitError = generateBills.error;
  const submitErrorMessage =
    submitError instanceof ApiError
      ? submitError.message
      : submitError instanceof Error
        ? submitError.message
        : null;

  return (
    <form onSubmit={handleSubmit(onSubmit)} noValidate className="space-y-4">
      {/* discriminant(billingType)는 사용자 입력이 아니라 defaultValues 로 선택 정책 유형이 고정되며,
          hidden 으로 register 해 제출 데이터에 포함되도록만 한다(폼은 정책별 key 로 리마운트됨). */}
      <input type="hidden" {...register('billingType')} />

      {isSelected && (
        <div>
          <span className="mb-1.5 block text-sm font-semibold text-ink">
            청구 대상 부원 <span className="text-coral-deep">*</span>
          </span>
          {membersFailure.isShown ? (
            <ListLoadError
              message="부원 명단을 불러오지 못했어요."
              onRetry={membersFailure.retry}
              isRetrying={membersFailure.isRetrying}
            />
          ) : members === undefined ? (
            <div role="status" aria-label="부원 목록 불러오는 중" className="delayed-show">
              <Spinner size={16} className="text-charcoal-3" />
            </div>
          ) : members.length === 0 ? (
            <p className="rounded-md border border-dashed border-line px-4 py-3 text-sm text-charcoal-2">
              활성 부원이 없어요.
            </p>
          ) : (
            <div className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-line p-2">
              {members.map((member) => (
                <label
                  key={member.userId}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1.5 text-sm hover:bg-graysoft max-md:min-h-11"
                >
                  <input
                    type="checkbox"
                    checked={selectedUserIds.includes(member.userId)}
                    onChange={() => toggleMember(member.userId)}
                    className="h-4 w-4 accent-ink"
                  />
                  <span className="text-ink">{member.name}</span>
                  <span className="text-xs text-charcoal-3">{member.studentId}</span>
                </label>
              ))}
            </div>
          )}
          {selectedUserIds.length > 0 && (
            <p className="mt-1 text-xs text-charcoal-3">{selectedUserIds.length}명 선택됨</p>
          )}
          {memberError && <p role="alert" className="mt-1 text-xs text-coral-deep">{memberError}</p>}
        </div>
      )}

      {policy.billingType === 'MONTHLY' && (
        <Field
          id="bill-period-month"
          label="청구 회차 (YYYY-MM)"
          required
          error={errors.billingPeriod?.message}
        >
          <input
            id="bill-period-month"
            type="text"
            placeholder="2026-07"
            {...register('billingPeriod')}
            className={cn(inputCls, errors.billingPeriod && errorInputCls)}
          />
        </Field>
      )}

      {policy.billingType === 'YEARLY' && (
        <>
          <Field
            id="bill-period-year"
            label="청구 연도 (YYYY)"
            required
            error={errors.billingPeriod?.message}
          >
            <input
              id="bill-period-year"
              type="text"
              placeholder="2026"
              {...register('billingPeriod')}
              className={cn(inputCls, errors.billingPeriod && errorInputCls)}
            />
          </Field>
          <Field id="bill-due-year" label="마감일 (선택)" error={errors.dueDate?.message}>
            <input
              id="bill-due-year"
              type="date"
              {...register('dueDate')}
              className={cn(inputCls, errors.dueDate && errorInputCls)}
            />
          </Field>
        </>
      )}

      {policy.billingType === 'SEMESTER' && (
        <>
          <Field
            id="bill-label-semester"
            label="회차 라벨"
            required
            error={errors.billingPeriod?.message}
          >
            <input
              id="bill-label-semester"
              type="text"
              placeholder="2026-1학기"
              {...register('billingPeriod')}
              className={cn(inputCls, errors.billingPeriod && errorInputCls)}
            />
          </Field>
          <Field
            id="bill-start-semester"
            label="시작일"
            required
            error={'billingStartDate' in errors ? errors.billingStartDate?.message : undefined}
            hint={
              <p className="mt-1 text-xs text-charcoal-3">
                3월 1일·9월 1일보다 이르면 지난 학기 청구로 잡혀요.
              </p>
            }
          >
            <input
              id="bill-start-semester"
              type="date"
              {...register('billingStartDate')}
              className={cn(
                inputCls,
                'billingStartDate' in errors && errors.billingStartDate && errorInputCls,
              )}
            />
          </Field>
          <Field
            id="bill-end-semester"
            label="종료일"
            required
            error={'billingEndDate' in errors ? errors.billingEndDate?.message : undefined}
          >
            <input
              id="bill-end-semester"
              type="date"
              {...register('billingEndDate')}
              className={cn(
                inputCls,
                'billingEndDate' in errors && errors.billingEndDate && errorInputCls,
              )}
            />
          </Field>
          <Field id="bill-due-semester" label="마감일" required error={errors.dueDate?.message}>
            <input
              id="bill-due-semester"
              type="date"
              {...register('dueDate')}
              className={cn(inputCls, errors.dueDate && errorInputCls)}
            />
          </Field>
        </>
      )}

      {policy.billingType === 'ONE_TIME' && (
        <>
          <Field
            id="bill-label-onetime"
            label="회차 라벨"
            required
            error={errors.billingPeriod?.message}
          >
            <input
              id="bill-label-onetime"
              type="text"
              placeholder="MT참가비"
              {...register('billingPeriod')}
              className={cn(inputCls, errors.billingPeriod && errorInputCls)}
            />
          </Field>
          <Field
            id="bill-start-onetime"
            label="행사일"
            required
            error={'billingStartDate' in errors ? errors.billingStartDate?.message : undefined}
          >
            <input
              id="bill-start-onetime"
              type="date"
              {...register('billingStartDate')}
              className={cn(
                inputCls,
                'billingStartDate' in errors && errors.billingStartDate && errorInputCls,
              )}
            />
          </Field>
          <Field id="bill-due-onetime" label="마감일" required error={errors.dueDate?.message}>
            <input
              id="bill-due-onetime"
              type="date"
              {...register('dueDate')}
              className={cn(inputCls, errors.dueDate && errorInputCls)}
            />
          </Field>
        </>
      )}

      {submitErrorMessage && (
        <p role="alert" className="rounded-md bg-coral/5 px-4 py-3 text-sm text-coral-deep">{submitErrorMessage}</p>
      )}

      <FeeDialogFooter status={generateBills.isPending ? '청구 발행 중' : null}>
        <button
          type="button"
          onClick={onCancel}
          disabled={isSubmitting || generateBills.isPending}
          className="flex-1 rounded-md border border-line py-3 text-sm font-semibold text-charcoal-2 transition-colors hover:bg-graysoft disabled:opacity-50"
        >
          취소
        </button>
        <button
          type="submit"
          disabled={isSubmitting || generateBills.isPending}
          className={cn(
            'inline-flex flex-1 items-center justify-center gap-1.5 rounded-md py-3 text-sm font-semibold text-paper transition-colors',
            'bg-ink hover:bg-ink-deep',
            (isSubmitting || generateBills.isPending) && 'cursor-not-allowed opacity-60',
          )}
        >
          {generateBills.isPending && <ButtonSpinner />}발행
        </button>
      </FeeDialogFooter>
    </form>
  );
}

// 폼 기본값을 정책 유형에 맞춘 discriminatedUnion 분기로 채운다(billingType 고정).
function defaultValuesFor(billingType: FeePolicy['billingType']): GenerateBillsInput {
  switch (billingType) {
    case 'MONTHLY':
      return { billingType: 'MONTHLY', billingPeriod: '', dueDate: '' };
    case 'YEARLY':
      return { billingType: 'YEARLY', billingPeriod: '', dueDate: '' };
    case 'SEMESTER':
      return {
        billingType: 'SEMESTER',
        billingPeriod: '',
        billingStartDate: '',
        billingEndDate: '',
        dueDate: '',
      };
    case 'ONE_TIME':
      return {
        billingType: 'ONE_TIME',
        billingPeriod: '',
        billingStartDate: '',
        dueDate: '',
      };
  }
}
