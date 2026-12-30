'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useRef, useState } from 'react';
import { useForm, type FieldErrors } from 'react-hook-form';

import { useSubmitAssemblyVerificationMutation } from '@duing/hooks';
import type { AssemblyRideDirection } from '@duing/types';

import { Field } from '@/app/_components/Field';
import { extractErrorMessage } from '@/app/_lib/extractErrorMessage';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { verificationFormSchema, type VerificationFormValues } from '../_lib/assemblyForms';
import { ASSEMBLY_INPUT_CLASS } from '../_lib/assemblyUi';
import { directionOptions, TRANSPORT_LABELS } from '../_lib/assemblyView';
import { ChoiceField } from './ChoiceField';
import { ConsentField, type ConsentItem } from './ConsentField';
import { PhotoField } from './PhotoField';

const CONSENT_ITEMS: ReadonlyArray<ConsentItem> = [
  { label: '수집 주체', value: '두잉 운영팀' },
  { label: '수집 항목', value: '이름, 학번, 학생증 사진(이름·학교·학과·학번·재학 상태), 이용한 교통수단과 방향, 영수증 사진, 총회 현장 사진(학교로 가는 길만), 택시팟에 적는 구간·탄 시각·교통비·메모·오픈채팅 링크' },
  { label: '이용 목적', value: '택시팟 글을 올리는 재학생과 교통비 이용 내역 확인' },
  {
    label: '보유 기간',
    value:
      '사진은 승인·거절 즉시 삭제하고, 처리되지 않은 사진과 나머지 정보는 신청 7일 뒤 자동 삭제해요. 삭제 전에 만들어진 데이터베이스 백업에는 백업 생성 후 30일 동안 남을 수 있어요.',
  },
  {
    label: '거부할 권리',
    value: '동의하지 않아도 돼요. 택시팟 글만 올릴 수 없고, 총회 참석과 안내 조회에는 영향이 없어요.',
  },
];

type PhotoFieldName = 'studentCardPhoto' | 'receiptPhoto' | 'venuePhoto';

const PHOTO_FIELDS: ReadonlyArray<{ name: PhotoFieldName; id: string; label: string; guide: string }> = [
  {
    name: 'studentCardPhoto',
    id: 'student-card',
    label: '학생증',
    guide:
      '이름·학교·학과·학번·재학 상태가 모두 보여야 해요. 실물 학생증에는 재학 상태가 없는 경우가 많으니 모바일 학생증이나 학교 포털 화면을 캡처해 주세요. 주민등록번호·생년월일은 가려 주세요.',
  },
  {
    name: 'receiptPhoto',
    id: 'receipt',
    label: '영수증',
    guide:
      '무엇을 탔는지와 날짜·금액이 보여야 해요. 기차·버스는 승차권 화면도 괜찮아요. 카드번호와 집 주소는 가려 주세요.',
  },
  {
    name: 'venuePhoto',
    id: 'venue',
    label: '총회 현장',
    guide: '총회 현장에서 찍은 사진을 올려 주세요. 다른 사람 얼굴은 가려 주세요.',
  },
];

type Props = {
  /** 아직 신청하지 않았거나 거절된 방향. */
  directions: AssemblyRideDirection[];
  onSubmitted: (recoveryCode: string) => void;
};

export function VerificationForm({ directions, onSubmitted }: Props) {
  const submitMutation = useSubmitAssemblyVerificationMutation();
  const photoButtonRefs = useRef<Partial<Record<PhotoFieldName, HTMLButtonElement | null>>>({});
  const [busyCount, setBusyCount] = useState(0);
  const {
    register,
    handleSubmit,
    setValue,
    setError,
    watch,
    formState: { errors },
  } = useForm<VerificationFormValues>({
    resolver: zodResolver(verificationFormSchema),
    defaultValues: {
      name: '',
      studentId: '',
      direction: directions.length === 1 ? directions[0] : undefined,
      consent: false,
    },
  });
  const direction = watch('direction');
  const needsVenuePhoto = direction === 'TO_SCHOOL';

  const submit = ({ consent: _consent, venuePhoto, ...values }: VerificationFormValues) => {
    if (submitMutation.isPending) return;
    // 폼을 연 채 아래에서 그 방향을 복구하면 라디오는 사라져도 값이 남는다.
    if (!directions.includes(values.direction)) {
      setError('direction', { message: '방향을 골라 주세요.' });
      return;
    }
    // mutate 콜백은 폼이 먼저 사라지면 불리지 않는다 — 한 번뿐인 복구 코드를 잃지 않게 프로미스로 받는다. 실패는 아래 안내가 그린다.
    submitMutation
      .mutateAsync({ ...values, venuePhoto: values.direction === 'TO_SCHOOL' ? (venuePhoto ?? null) : null })
      .then(
        ({ recoveryCode }) => onSubmitted(recoveryCode),
        () => undefined,
      );
  };

  // 사진 칸은 등록된 입력이 아니라 오류로 포커스가 가지 않는다 — 사진만 빠졌으면 버튼이 먹통처럼 보인다.
  const focusMissingPhoto = (formErrors: FieldErrors<VerificationFormValues>) => {
    if (formErrors.name || formErrors.studentId || formErrors.direction || formErrors.transport) return;
    const missing = PHOTO_FIELDS.find(({ name }) => formErrors[name]);
    if (missing) photoButtonRefs.current[missing.name]?.focus();
  };

  return (
    <form onSubmit={handleSubmit(submit, focusMissingPhoto)} noValidate aria-label="재학생 인증 신청" className="card space-y-5 p-5 md:p-6">
      <p className="break-keep text-[14px] text-charcoal-2">
        학교로 가는 길과 집으로 가는 길을 따로 신청해요. 승인되면 방향마다 글을 하나씩 올릴 수 있어요.
      </p>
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

      <ChoiceField
        legend="어느 방향인가요?"
        options={directionOptions(directions)}
        error={errors.direction?.message}
        radio={register('direction')}
      />
      <ChoiceField
        legend="무엇을 탔나요?"
        options={TRANSPORT_LABELS}
        error={errors.transport?.message}
        radio={register('transport')}
      />

      {PHOTO_FIELDS.map(({ name, id, label, guide }) => (
        // 현장 사진 칸은 떼지 않고 숨긴다 — 방향을 되돌렸을 때 미리보기 없이 앞서 고른 사진이 전송되지 않게.
        <PhotoField
          key={name}
          hidden={name === 'venuePhoto' && !needsVenuePhoto}
          id={id}
          label={label}
          guide={guide}
          error={errors[name]?.message}
          disabled={submitMutation.isPending}
          buttonRef={(button) => {
            photoButtonRefs.current[name] = button;
          }}
          onChange={(photo) => setValue(name, photo, { shouldValidate: true })}
          onFail={(message) => {
            // register 하지 않은 필드라 resetField 는 값을 지우지 못한다.
            setValue(name, undefined as unknown as Blob);
            setError(name, { message });
          }}
          onBusyChange={(busy) => setBusyCount((count) => count + (busy ? 1 : -1))}
        />
      ))}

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
      <button type="submit" disabled={busyCount > 0 || submitMutation.isPending} className="btn btn-primary min-h-11 w-full">
        {submitMutation.isPending && <ButtonSpinner />}
        인증 신청
      </button>
    </form>
  );
}
