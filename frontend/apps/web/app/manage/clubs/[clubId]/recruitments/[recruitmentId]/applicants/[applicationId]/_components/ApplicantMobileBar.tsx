'use client';

import { useEffect, useRef } from 'react';

import { ChevronLeft, ChevronRight } from 'lucide-react';

import { cn } from '@/app/_lib/cn';
import { ButtonSpinner } from '@/components/loading/Spinner';

import { useApplicantNavigation, type ApplicantNavigationTarget } from './useApplicantNavigation';

type Props = ApplicantNavigationTarget & {
  /** 바꿀 수 있는 상태가 남아 있는지 — 없으면 이전·다음만 글자와 함께 폭을 나눠 갖는다. */
  canChangeStatus: boolean;
  isPending: boolean;
  onStatusChangeClick: () => void;
};

const STEP_BUTTON_CLASS =
  'inline-flex h-12 items-center justify-center gap-1 rounded-md border border-line text-sm font-medium text-charcoal-2 hover:border-sage disabled:cursor-not-allowed disabled:opacity-50 aria-disabled:cursor-not-allowed aria-disabled:opacity-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink';

/** 지원자 상세의 모바일(768px 미만) 아래 고정 바 — 위로 올라가지 않고 다음 지원자로 넘기고 상태를 바꾼다. */
export function ApplicantMobileBar({
  canChangeStatus,
  isPending,
  onStatusChangeClick,
  ...target
}: Props) {
  const { hasPrevious, hasNext, goToPrevious, goToNext } = useApplicantNavigation(target);
  const barRef = useRef<HTMLDivElement>(null);
  const couldChangeStatusRef = useRef(canChangeStatus);
  const stepButtonClass = cn(STEP_BUTTON_CLASS, canChangeStatus ? 'w-12 shrink-0' : 'flex-1');

  // 결과를 정하면 초점이 있던 '상태 변경' 이 사라진다 — 문서 맨 위로 빠지지 않게 바가 받는다.
  useEffect(() => {
    if (couldChangeStatusRef.current && !canChangeStatus && document.activeElement === document.body) {
      barRef.current?.focus({ preventScroll: true });
    }
    couldChangeStatusRef.current = canChangeStatus;
  }, [canChangeStatus]);

  // 보내는 동안 다른 지원자로 넘어가면 실패를 알릴 화면이 사라진다. disabled 가 아닌 것은 시트가 닫히며 돌아올 초점을 받기 위해서다.
  const unlessPending = (action: () => void) => () => {
    if (!isPending) action();
  };

  return (
    <div
      ref={barRef}
      role="region"
      aria-label="지원자 이동과 상태 변경"
      tabIndex={-1}
      data-bottom-bar
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper pb-[env(safe-area-inset-bottom)] outline-none"
    >
      <div className="mx-auto flex max-w-6xl gap-2 px-4 py-3 sm:px-6">
        <button
          type="button"
          aria-label="이전 지원자"
          disabled={!hasPrevious}
          aria-disabled={isPending || undefined}
          onClick={unlessPending(goToPrevious)}
          className={stepButtonClass}
        >
          <ChevronLeft size={18} aria-hidden />
          {!canChangeStatus && '이전'}
        </button>
        <button
          type="button"
          aria-label="다음 지원자"
          disabled={!hasNext}
          aria-disabled={isPending || undefined}
          onClick={unlessPending(goToNext)}
          className={stepButtonClass}
        >
          {!canChangeStatus && '다음'}
          <ChevronRight size={18} aria-hidden />
        </button>
        {canChangeStatus && (
          <button
            type="button"
            aria-haspopup="dialog"
            aria-disabled={isPending || undefined}
            onClick={unlessPending(onStatusChangeClick)}
            className="btn btn-primary min-h-12 flex-1 aria-disabled:cursor-not-allowed aria-disabled:opacity-50"
          >
            {isPending && <ButtonSpinner />}
            상태 변경
          </button>
        )}
      </div>
    </div>
  );
}
