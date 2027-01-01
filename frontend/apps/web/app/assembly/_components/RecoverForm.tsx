'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';

import { useRecoverAssemblyVerificationMutation } from '@duing/hooks';

import { Field } from '@/app/_components/Field';
import { useToast } from '@/app/_components/toast/ToastProvider';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { normalizeRecoveryCode, recoverFormSchema, type RecoverFormValues } from '../_lib/assemblyForms';
import { ASSEMBLY_INPUT_CLASS } from '../_lib/assemblyUi';

export function RecoverForm() {
  const recoverMutation = useRecoverAssemblyVerificationMutation();
  const { addToast } = useToast();
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<RecoverFormValues>({
    resolver: zodResolver(recoverFormSchema),
    defaultValues: { studentId: '', recoveryCode: '' },
  });

  const submit = ({ studentId, recoveryCode }: RecoverFormValues) => {
    if (recoverMutation.isPending) return;
    recoverMutation.mutate(
      { studentId, recoveryCode: normalizeRecoveryCode(recoveryCode) },
      { onSuccess: () => addToast('인증 정보를 불러왔어요.') },
    );
  };

  return (
    <form onSubmit={handleSubmit(submit)} noValidate aria-label="복구 코드로 불러오기" className="card space-y-4 p-5 md:p-6">
      <h2 className="text-[17px]">이미 신청했나요?</h2>
      <p className="break-keep text-[13.5px] text-charcoal-2">
        학번과 복구 코드로 이 브라우저에 인증을 불러와요. 전에 쓰던 브라우저에서는 인증이 풀려요. 복구 코드는 방향마다 달라요.
      </p>
      <div className="grid gap-4 md:grid-cols-2">
        <Field id="recover-student-id" label="학번" error={errors.studentId?.message}>
          <input
            id="recover-student-id"
            inputMode="numeric"
            autoComplete="off"
            maxLength={8}
            className={ASSEMBLY_INPUT_CLASS}
            {...register('studentId')}
          />
        </Field>
        <Field id="recover-code" label="복구 코드" error={errors.recoveryCode?.message}>
          <input
            id="recover-code"
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder="XXXX-XXXX-XXXX"
            className={ASSEMBLY_INPUT_CLASS}
            {...register('recoveryCode')}
          />
        </Field>
      </div>
      {recoverMutation.isError && (
        <p key={recoverMutation.submittedAt} role="alert" className="rounded-md bg-coral/10 px-3 py-2 text-[13.5px] text-coral-deep">
          {extractErrorMessage(recoverMutation.error) ?? '불러오지 못했어요. 잠시 후 다시 시도해 주세요.'}
        </p>
      )}
      <button type="submit" disabled={recoverMutation.isPending} className="btn btn-secondary min-h-11 w-full">
        {recoverMutation.isPending && <ButtonSpinner />}
        인증 불러오기
      </button>
    </form>
  );
}
