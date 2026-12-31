'use client';

import { useRef, useState } from 'react';
import { ApiError } from '@duing/api';
import {
  useCreateInterviewRoundMutation,
  useUpdateInterviewRoundMutation,
  useInterviewRoundDetailQuery,
} from '@duing/hooks';
import { ListLoadError } from '@/app/_components/ListLoadError';
import { useLoadFailure } from '@/app/_lib/useLoadFailure';
import { LoadingGate } from '@/components/loading/LoadingGate';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { WizardFooter } from './WizardFooter';

// Step2: 라운드 정보 입력 및 첫 저장(생성 모드) 또는 수정(이어하기 모드).
//
// 생성 모드 (roundId === null):
//   - title(필수), availabilityDeadline(필수), location(선택) 입력
//   - undecidedSelectedCount > 0 이면 전환 경고 표시 (§10.3)
//   - useCreateInterviewRoundMutation → setRoundId → Step3
//
// 이어하기 모드 (roundId !== null):
//   - detailQuery 프리필 (멤버 변경 불가 — BE 계약에 멤버 추가 API 없음)
//   - 변경분만 useUpdateInterviewRoundMutation (무변경이면 호출 생략) → Step3

type Props = {
  recruitmentId: number;
  roundId: number | null;
  selectedApplicationIds: number[];
  /** Step1 에서 선택된 미결정(SUBMITTED·ON_HOLD) 후보 수 (생성 모드에서 전환 경고 표시용) */
  undecidedSelectedCount: number;
  onRoundCreated: (roundId: number) => void;
  onNext: () => void;
};

export function Step2RoundForm({
  recruitmentId,
  roundId,
  selectedApplicationIds,
  undecidedSelectedCount,
  onRoundCreated,
  onNext,
}: Props) {
  const isResumeMode = roundId !== null;

  const detailQuery = useInterviewRoundDetailQuery(roundId ?? 0, {
    enabled: isResumeMode,
  });
  const detail = detailQuery.data;
  const headingRef = useRef<HTMLHeadingElement>(null);
  const loadFailure = useLoadFailure(detailQuery, headingRef);

  const [title, setTitle] = useState('');
  const [availabilityDeadline, setAvailabilityDeadline] = useState('');
  const [location, setLocation] = useState('');
  const [apiError, setApiError] = useState<string | null>(null);

  // 이어하기 모드: detailQuery 로드 완료 후 1회 프리필
  const [prefilledRoundId, setPrefilledRoundId] = useState<number | null>(null);
  if (isResumeMode && detail && detail.roundId !== prefilledRoundId) {
    setTitle(detail.title);
    setAvailabilityDeadline(detail.availabilityDeadline?.slice(0, 16) ?? '');
    setLocation(detail.location ?? '');
    setPrefilledRoundId(detail.roundId);
  }

  const createMutation = useCreateInterviewRoundMutation(recruitmentId);
  const updateMutation = useUpdateInterviewRoundMutation(recruitmentId, roundId ?? 0);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setApiError(null);

    try {
      if (isResumeMode && roundId !== null) {
        // 이어하기 모드 — 변경분만 PATCH
        const originalTitle = detail?.title ?? '';
        const originalDeadline = detail?.availabilityDeadline?.slice(0, 16) ?? '';
        const originalLocation = detail?.location ?? '';

        const hasChanges =
          title !== originalTitle ||
          availabilityDeadline !== originalDeadline ||
          location !== originalLocation;

        if (hasChanges) {
          await updateMutation.mutateAsync({
            title: title || undefined,
            availabilityDeadline: availabilityDeadline || undefined,
            location: location || undefined,
          });
        }
        onNext();
      } else {
        // 생성 모드 — 첫 persist
        const result = await createMutation.mutateAsync({
          title,
          availabilityDeadline: availabilityDeadline || undefined,
          location: location || undefined,
          applicationIds: selectedApplicationIds,
        });
        onRoundCreated(result.roundId);
        onNext();
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setApiError(error.message);
      } else {
        setApiError('라운드 저장 중 오류가 발생했습니다.');
      }
    }
  };

  const isPending = createMutation.isPending || updateMutation.isPending;

  if (loadFailure.isShown) {
    return (
      <div className="space-y-6 max-md:space-y-3">
        <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-ink-deep outline-none max-md:sr-only">라운드 정보</h2>
        <ListLoadError message="라운드 정보를 불러오지 못했어요." onRetry={loadFailure.retry} isRetrying={loadFailure.isRetrying} />
      </div>
    );
  }

  if (isResumeMode && detail === undefined) {
    return <LoadingGate label="라운드 정보 불러오는 중" className="min-h-0 py-8" />;
  }

  return (
    <div className="space-y-6 max-md:space-y-3">
      <h2 ref={headingRef} tabIndex={-1} className="text-base font-semibold text-ink-deep outline-none max-md:sr-only">라운드 정보</h2>

      {isResumeMode && (
        <div className="rounded-md border border-sky/30 bg-sky/10 px-3 py-2 text-sm text-sky-deep">
          이어하기 모드입니다. 라운드 정보를 수정하고 다음으로 진행하세요.
        </div>
      )}

      {!isResumeMode && undecidedSelectedCount > 0 && (
        <div className="rounded-md border border-warm/40 bg-warm/10 px-3 py-2 text-sm text-warm-deep">
          미결정 지원자 {undecidedSelectedCount}명이 면접 대상으로 전환됩니다.
        </div>
      )}

      <form onSubmit={handleSubmit} className="space-y-4 max-md:card max-md:p-4">
        <label className="block text-sm">
          <span className="block text-xs font-medium text-charcoal-2 max-md:text-[13px]">
            라운드 제목 <span className="text-coral-deep">*</span>
          </span>
          <input
            type="text"
            id="round-title"
            value={title}
            onChange={(event) => setTitle(event.target.value)}
            required
            placeholder="예: 1차 면접"
            aria-label="라운드 제목"
            className="mt-1 w-full rounded-md border border-field px-3 py-2 text-sm max-md:min-h-11 focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15"
          />
        </label>

        <label className="block text-sm">
          <span className="block text-xs font-medium text-charcoal-2 max-md:text-[13px]">
            가능시간 제출 마감 <span className="text-coral-deep">*</span>
          </span>
          <input
            type="datetime-local"
            id="availability-deadline"
            value={availabilityDeadline}
            onChange={(event) => setAvailabilityDeadline(event.target.value)}
            required
            aria-label="가능시간 제출 마감"
            className="mt-1 w-full rounded-md border border-field px-3 py-2 text-sm max-md:min-h-11 focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15"
          />
        </label>

        <label className="block text-sm">
          <span className="block text-xs font-medium text-charcoal-2 max-md:text-[13px]">장소 (선택)</span>
          <input
            type="text"
            id="round-location"
            value={location}
            onChange={(event) => setLocation(event.target.value)}
            placeholder="예: 공학관 2201호"
            aria-label="장소"
            className="mt-1 w-full rounded-md border border-field px-3 py-2 text-sm max-md:min-h-11 focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15"
          />
        </label>

        {apiError && (
          <div
            role="alert"
            className="rounded-md border border-coral/40 bg-coral/10 px-3 py-2 text-sm text-coral-deep"
          >
            {apiError}
          </div>
        )}

        <WizardFooter className="flex items-center justify-between pt-4">
          <div className="max-md:hidden" />
          <button
            type="submit"
            disabled={isPending}
            className="inline-flex items-center gap-1.5 rounded-md bg-ink px-4 py-2 text-sm font-medium text-white hover:bg-ink-deep disabled:cursor-not-allowed disabled:opacity-40"
          >
            {isPending && <ButtonSpinner />}
            {isResumeMode ? '저장하고 다음' : '라운드 생성'}
          </button>
        </WizardFooter>
      </form>
    </div>
  );
}
