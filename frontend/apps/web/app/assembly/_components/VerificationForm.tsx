'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';

import { useSubmitAssemblyVerificationMutation } from '@duing/hooks';

import { Field } from '@/app/_components/Field';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { verificationFormSchema, type VerificationFormValues } from '../_lib/assemblyForms';
import { ASSEMBLY_INPUT_CLASS } from '../_lib/assemblyUi';
import { compressStudentCard } from '../_lib/compressStudentCard';
import { ConsentField, type ConsentItem } from './ConsentField';

const CONSENT_ITEMS: ReadonlyArray<ConsentItem> = [
  { label: '수집 주체', value: '두잉 운영팀' },
  { label: '수집 항목', value: '이름, 학번, 학생증 사진, 택시팟에 등록하는 오픈채팅 링크' },
  { label: '이용 목적', value: '택시팟 글을 올리는 재학생 확인' },
  {
    label: '보유 기간',
    value:
      '학생증 사진은 승인·거절 즉시 삭제하고, 나머지는 신청 7일 뒤 자동 삭제해요. 삭제 전에 만들어진 데이터베이스 백업에는 백업 생성 후 30일 동안 남을 수 있어요.',
  },
  {
    label: '거부할 권리',
    value: '동의하지 않아도 돼요. 택시팟 글만 올릴 수 없고, 총회 참석과 안내 조회에는 영향이 없어요.',
  },
];

export function VerificationForm({ onSubmitted }: { onSubmitted: (recoveryCode: string) => void }) {
  const submitMutation = useSubmitAssemblyVerificationMutation();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const photoButtonRef = useRef<HTMLButtonElement>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const {
    register,
    handleSubmit,
    setValue,
    setError,
    formState: { errors },
  } = useForm<VerificationFormValues>({
    resolver: zodResolver(verificationFormSchema),
    defaultValues: { name: '', studentId: '', consent: false },
  });

  // 미리보기 주소는 사진을 바꾸거나 화면을 떠날 때 놓아 준다.
  useEffect(() => {
    if (previewUrl === null) return;
    return () => URL.revokeObjectURL(previewUrl);
  }, [previewUrl]);

  const selectPhoto = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.currentTarget;
    const file = input.files?.[0];
    if (!file) return;
    setIsCompressing(true);
    try {
      const compressed = await compressStudentCard(file);
      setValue('photo', compressed, { shouldValidate: true });
      setPreviewUrl(URL.createObjectURL(compressed));
    } catch (compressError) {
      // 새로 고른 사진이 실패했는데 앞 사진이 남아 있으면 엉뚱한 사진이 올라간다 — 함께 비운다.
      // register 하지 않은 필드라 resetField 는 값을 지우지 못한다.
      setValue('photo', undefined as unknown as Blob);
      setPreviewUrl(null);
      setError('photo', {
        message: extractErrorMessage(compressError) ?? '사진을 읽지 못했어요. 다른 사진을 골라 주세요.',
      });
    } finally {
      setIsCompressing(false);
      // 같은 파일을 다시 골라도 change 가 일어나게 비운다.
      input.value = '';
    }
  };

  const submit = ({ name, studentId, photo }: VerificationFormValues) => {
    if (submitMutation.isPending) return;
    // mutate 콜백은 폼이 먼저 사라지면 불리지 않는다 — 한 번뿐인 복구 코드를 잃지 않게 프로미스로 받는다. 실패는 아래 안내가 그린다.
    submitMutation.mutateAsync({ name, studentId, photo }).then(
      ({ recoveryCode }) => onSubmitted(recoveryCode),
      () => undefined,
    );
  };

  // 사진 칸은 등록된 입력이 아니라 오류로 포커스가 가지 않는다 — 사진만 빠졌으면 버튼이 먹통처럼 보인다.
  const focusPhotoWhenOnlyMissing = (formErrors: FieldErrors<VerificationFormValues>) => {
    if (formErrors.photo && !formErrors.name && !formErrors.studentId) photoButtonRef.current?.focus();
  };

  return (
    <form onSubmit={handleSubmit(submit, focusPhotoWhenOnlyMissing)} noValidate aria-label="재학생 인증 신청" className="card space-y-5 p-5 md:p-6">
      <div className="grid gap-5 md:grid-cols-2">
        <Field id="verify-name" label="이름" required error={errors.name?.message}>
          <input id="verify-name" autoComplete="name" maxLength={30} className={ASSEMBLY_INPUT_CLASS} {...register('name')} />
        </Field>
        <Field id="verify-student-id" label="학번" required error={errors.studentId?.message}>
          <input
            id="verify-student-id"
            inputMode="numeric"
            autoComplete="off"
            maxLength={8}
            placeholder="숫자 8자리"
            className={ASSEMBLY_INPUT_CLASS}
            {...register('studentId')}
          />
        </Field>
      </div>

      <div role="group" aria-labelledby="verify-photo-label" aria-describedby="verify-photo-guide verify-photo-error">
        <p id="verify-photo-label" className="mb-1.5 text-sm font-semibold text-ink">
          학생증 사진 <span className="text-coral-deep">*</span>
        </p>
        <p id="verify-photo-guide" className="mb-3 break-keep text-[13.5px] text-charcoal-2">
          주민등록번호·생년월일 등 이름·학번·사진 외 정보는 가려 주세요. 모바일 학생증 캡처도 괜찮아요.
        </p>
        {previewUrl !== null && (
          // eslint-disable-next-line @next/next/no-img-element -- 기기 안 blob 미리보기라 next/image 최적화 대상이 아니다.
          <img
            src={previewUrl}
            alt="올릴 학생증 사진 미리보기"
            className="mb-3 max-h-72 w-full rounded-md border border-line bg-graysoft object-contain"
          />
        )}
        <input
          ref={fileInputRef}
          data-testid="student-card-input"
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => void selectPhoto(event)}
        />
        <button
          ref={photoButtonRef}
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isCompressing || submitMutation.isPending}
          className="btn btn-secondary min-h-11 w-full"
        >
          {isCompressing && <ButtonSpinner />}
          {previewUrl === null ? '사진 고르기' : '다른 사진 고르기'}
        </button>
        <p id="verify-photo-error" role="alert" className="mt-1 text-xs text-coral-deep empty:hidden">
          {errors.photo?.message}
        </p>
      </div>

      <ConsentField
        id="verify-consent"
        items={CONSENT_ITEMS}
        error={errors.consent?.message}
        checkbox={register('consent')}
      />

      {submitMutation.isError && (
        <p key={submitMutation.submittedAt} role="alert" className="rounded-md bg-coral/10 px-3 py-2 text-[13.5px] text-coral-deep">
          {extractErrorMessage(submitMutation.error) ?? '신청하지 못했어요. 잠시 후 다시 시도해 주세요.'}
        </p>
      )}
      <button type="submit" disabled={isCompressing || submitMutation.isPending} className="btn btn-primary min-h-11 w-full">
        {submitMutation.isPending && <ButtonSpinner />}
        인증 신청
      </button>
    </form>
  );
}
