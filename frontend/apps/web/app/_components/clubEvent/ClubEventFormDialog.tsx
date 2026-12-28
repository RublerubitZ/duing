'use client';

import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { ApiError, httpFallbackMessage } from '@duing/api';
import { createClubEventSchema } from '@duing/schemas';
import type { CreateClubEventInput } from '@duing/schemas';
import { cn } from '@/app/_lib/cn';
import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { ButtonSpinner } from '@/components/loading/Spinner';

import { FormSwitch } from '../FormSwitch';
import { ModerationReasonField } from '../ModerationReasonField';
import { ClubEventPublicFields } from './ClubEventPublicFields';

/** 저장할 값 — 앞뒤 공백을 지우고 시각에 초를 붙인 뒤다. 빈 칸은 빈 문자열이다. */
export type ClubEventFormResult = {
  title: string;
  description: string;
  startAt: string;
  endAt: string;
  location: string;
  isPublic: boolean;
  posterImageUrl: string;
  linkUrl: string;
};

type Props = {
  heading: string;
  submitLabel: string;
  defaultValues?: Partial<CreateClubEventInput>;
  /** 맨 위 안내(총동연 조치 사유 등). */
  notice?: ReactNode;
  /** 총동연 수정 — 주면 공개 스위치 대신 사유 칸(필수)이 나온다. 공개를 끄는 길은 '공개 내리기' 하나다. */
  reasonHint?: string;
  isSaving: boolean;
  saveError: Error | null;
  /** 제출마다 달라지는 값 — 같은 오류 문구도 다시 읽히게 한다. */
  saveAttempt: number;
  onSave: (event: ClubEventFormResult, reason: string) => void;
  onClose: () => void;
};

const INPUT_CLASS =
  'w-full rounded-xl border border-field px-4 py-3 text-sm outline-none focus:border-ink focus:ring-1 focus:ring-ink';

// datetime-local 입력(KST 벽시계, Schedule Time)은 원문 그대로 초만 붙여 전송한다.
// new Date(...).toISOString() 은 UTC 로 변환되어 백엔드 LocalDateTime 에 -9시간으로 저장된다 (/TIMEZONE.md)
const toKstWallClock = (datetimeLocal: string): string => `${datetimeLocal}:00`;

/** 동아리 일정 작성 창 — 동아리(ClubEventFormModal)와 총동연(동아리 행사 관리)이 저장 함수만 바꿔 같이 쓴다. */
export function ClubEventFormDialog({
  heading,
  submitLabel,
  defaultValues,
  notice,
  reasonHint,
  isSaving,
  saveError,
  saveAttempt,
  onSave,
  onClose,
}: Props) {
  const {
    control,
    register,
    handleSubmit,
    setValue,
    trigger,
    watch,
    formState: { errors, isSubmitted, isSubmitting },
  } = useForm<CreateClubEventInput>({
    resolver: zodResolver(createClubEventSchema),
    defaultValues: { isPublic: false, posterImageUrl: '', linkUrl: '', ...defaultValues },
  });
  const [isUploading, setIsUploading] = useState(false);
  const [reason, setReason] = useState('');
  const isPublic = watch('isPublic') ?? false;
  const isReasonMissing = reasonHint !== undefined && reason.trim() === '';

  const submit = (values: CreateClubEventInput) =>
    onSave(
      {
        title: values.title.trim(),
        description: values.description?.trim() ?? '',
        startAt: toKstWallClock(values.startAt),
        endAt: toKstWallClock(values.endAt),
        location: values.location?.trim() ?? '',
        isPublic: values.isPublic ?? false,
        posterImageUrl: values.posterImageUrl ?? '',
        linkUrl: values.linkUrl?.trim() ?? '',
      },
      reason.trim(),
    );

  const togglePublic = (next: boolean) => {
    setValue('isPublic', next);
    // 이미 저장을 눌러 본 뒤면 필수 여부가 바뀐 칸들의 오류를 바로 다시 정한다.
    if (isSubmitted) void trigger();
  };

  const fieldsSnapshot = JSON.stringify(
    watch(['title', 'startAt', 'endAt', 'location', 'description', 'isPublic', 'posterImageUrl', 'linkUrl']).map(
      (value) => value ?? '',
    ),
  );
  const [initialFieldsSnapshot] = useState(fieldsSnapshot);
  const { requestClose, overlayProps, closeDialogs } = useFormModalClose({
    isDirty: fieldsSnapshot !== initialFieldsSnapshot || reason !== '' || isUploading,
    isSaving,
    onClose,
  });
  const isSubmitBlocked = isSubmitting || isSaving || isUploading || isReasonMissing;
  const requiredWhenPublic = isPublic ? (
    <span className="text-coral-deep">*</span>
  ) : (
    <span className="text-xs font-normal text-charcoal-3">(선택)</span>
  );

  return (
    <div
      {...overlayProps}
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/35 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-label={heading}
    >
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-xl">
        <form onSubmit={handleSubmit(submit)} noValidate className="flex min-h-0 flex-1 flex-col">
          <h2 className="shrink-0 px-6 pb-4 pt-6 text-base font-bold text-ink">{heading}</h2>

          <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-6 pb-4">
            {notice}

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-ink">
                제목 <span className="text-coral-deep">*</span>
              </label>
              <input
                type="text"
                {...register('title')}
                className={cn(INPUT_CLASS, errors.title && 'border-coral focus:border-coral focus:ring-coral')}
              />
              {errors.title && <p className="mt-1 text-xs text-coral-deep">{errors.title.message}</p>}
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-ink">
                  시작 <span className="text-coral-deep">*</span>
                </label>
                <input type="datetime-local" {...register('startAt')} className={INPUT_CLASS} />
                {errors.startAt && <p className="mt-1 text-xs text-coral-deep">{errors.startAt.message}</p>}
              </div>
              <div>
                <label className="mb-1.5 block text-sm font-semibold text-ink">
                  종료 <span className="text-coral-deep">*</span>
                </label>
                <input type="datetime-local" {...register('endAt')} className={INPUT_CLASS} />
                {errors.endAt && <p className="mt-1 text-xs text-coral-deep">{errors.endAt.message}</p>}
              </div>
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-ink">장소 {requiredWhenPublic}</label>
              <input type="text" {...register('location')} className={INPUT_CLASS} />
              {errors.location && <p className="mt-1 text-xs text-coral-deep">{errors.location.message}</p>}
            </div>

            <div>
              <label className="mb-1.5 block text-sm font-semibold text-ink">설명 {requiredWhenPublic}</label>
              <textarea rows={4} {...register('description')} className={cn(INPUT_CLASS, 'resize-none')} />
              {errors.description && <p className="mt-1 text-xs text-coral-deep">{errors.description.message}</p>}
            </div>

            {reasonHint === undefined && (
              <div>
                <div className="flex items-center justify-between gap-3">
                  <span aria-hidden className="text-sm font-semibold text-ink">누구나 볼 수 있게 공개</span>
                  <FormSwitch checked={isPublic} onChange={togglePublic} ariaLabel="누구나 볼 수 있게 공개" />
                </div>
                <p className="mt-1.5 break-keep text-xs text-charcoal-3">
                  공연·발표회·전시처럼 누구나 올 수 있는 공식 행사만 공개해 주세요. 회의나 모임 같은 일정은 꺼 두면 부원에게만 보여요.
                </p>
                {isPublic && (
                  <p className="mt-3 break-keep rounded-xl bg-warm/10 px-4 py-3 text-sm text-warm-deep">
                    공식 행사가 아니라고 판단되면 총동연이 임의로 공개를 내리거나 삭제할 수 있어요. 삭제되면 부원 일정에서도 사라져요.
                  </p>
                )}
              </div>
            )}
            {isPublic && (
              <ClubEventPublicFields
                control={control}
                register={register}
                errors={errors}
                onUploadingChange={setIsUploading}
              />
            )}
            {reasonHint !== undefined && (
              <ModerationReasonField value={reason} onChange={setReason} hint={reasonHint} />
            )}
          </div>

          {/* 스크롤 영역 밖 — 어디까지 스크롤했든 실패 순간 버튼 줄 바로 위에 보인다. */}
          {saveError && (
            // 제출마다 새 요소로 그려 같은 문구도 다시 읽히게 한다 — 요청 전에 바로 막히면 대기 렌더 없이 오류로 가 요소가 그대로 남는다.
            <p key={saveAttempt} role="alert" className="mx-6 my-3 shrink-0 rounded-xl bg-coral/5 px-4 py-3 text-sm text-coral-deep">
              {/* 합성 문구('요청 실패 (502)')와 ApiError 가 아닌 예외의 원문은 사용자에게 사유가 아니다. */}
              {saveError instanceof ApiError && saveError.message !== httpFallbackMessage(saveError.status)
                ? saveError.message
                : '일정을 저장하지 못했어요. 잠시 후 다시 시도해 주세요.'}
            </p>
          )}

          <div className="flex shrink-0 gap-2 border-t border-line px-6 py-4 pb-[max(1rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={requestClose}
              disabled={isSaving}
              className="flex-1 rounded-xl border border-line py-3 text-sm font-semibold text-charcoal-2 hover:bg-graysoft disabled:cursor-not-allowed disabled:opacity-60"
            >
              취소
            </button>
            <button
              type="submit"
              disabled={isSubmitBlocked}
              className={cn(
                'inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl py-3 text-sm font-semibold text-white',
                'bg-ink hover:bg-ink/90',
                isSubmitBlocked && 'cursor-not-allowed opacity-60',
              )}
            >
              {isSaving && <ButtonSpinner />}
              {submitLabel}
            </button>
          </div>
        </form>
      </div>
      {closeDialogs}
    </div>
  );
}
