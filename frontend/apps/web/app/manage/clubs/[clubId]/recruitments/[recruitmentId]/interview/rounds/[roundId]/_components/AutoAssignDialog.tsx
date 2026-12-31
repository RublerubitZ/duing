'use client';

import { formatTimeKst } from '@duing/hooks';
import type { InterviewRoundDetail } from '@duing/types';

import { MOBILE_SHEET_DIALOG_CLASS } from '@/app/_components/ActionSheet';
import { cn } from '@/app/_lib/cn';
import { useDoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { ButtonSpinner } from '@/components/loading/Spinner';

import { deadlineText } from '../_lib/roundProgress';
import { pendingResponseCount } from './RoundCountCards';

// 자동배정 확인 모달 — COLLECTING 첫 실행(응답 종료·빠지는 사람·남은 날 안내)·ASSIGNING 재실행(재계산 경고) 분기.

type AutoAssignDialogProps = {
  detail: InterviewRoundDetail;
  onConfirm: () => void;
  onCancel: () => void;
  isPending: boolean;
};

/** 첫 실행 창에서 상황에 따라 붙는 안내의 제목 — 빠지는 사람, 기다릴 수 있는 날. 해당하지 않으면 null. */
function firstRunNoticeTitles(detail: InterviewRoundDetail, now: Date) {
  const { counts, deadlinePassed, availabilityDeadline } = detail;
  const pendingCount = pendingResponseCount(detail);
  const noSlotCount = counts.noAvailableSlotCount;

  const droppedTitle =
    pendingCount > 0 && noSlotCount > 0
      ? `답하지 않은 ${pendingCount}명과 되는 시간이 없는 ${noSlotCount}명은 빠집니다`
      : pendingCount > 0
        ? `아직 답하지 않은 ${pendingCount}명은 빠집니다`
        : noSlotCount > 0
          ? `되는 시간이 없는 ${noSlotCount}명은 빠집니다`
          : null;

  let waitTitle: string | null = null;
  if (availabilityDeadline !== null && !deadlinePassed && pendingCount > 0) {
    const { state, daysLeft } = deadlineText(availabilityDeadline, now);
    // passed 면 적지 않는다 — 마감 전에 받은 상세는 deadlinePassed 가 아직 false 다.
    if (state === 'upcoming') waitTitle = `마감까지 ${daysLeft}일 남았습니다`;
    else if (state === 'today') waitTitle = `오늘 ${formatTimeKst(availabilityDeadline)} 마감입니다`;
  }

  return { droppedTitle, waitTitle };
}

function Notice({ title, result }: { title: string; result: string }) {
  return (
    <li>
      <span className="block text-[15px] font-semibold text-ink-deep">{title}</span>{' '}
      <span className="mt-0.5 block">{result}</span>
    </li>
  );
}

export function AutoAssignDialog({ detail, onConfirm, onCancel, isPending }: AutoAssignDialogProps) {
  const doubleTapGuard = useDoubleTapGuard();
  const isBelowMd = useIsBelowMd();
  const isRerun = detail.status === 'ASSIGNING';
  const isMobileFirstRun = isBelowMd && !isRerun;
  const { droppedTitle, waitTitle } = firstRunNoticeTitles(detail, new Date());

  const firstRunTitle = !isBelowMd
    ? '자동배정 실행'
    : detail.deadlinePassed
      ? '시간을 정할까요?'
      : '응답을 그만 받고 시간을 정할까요?';

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
    >
      <DialogContent
        className={
          isMobileFirstRun
            ? cn('max-w-sm', MOBILE_SHEET_DIALOG_CLASS, 'max-md:overflow-y-auto')
            : 'max-w-sm max-md:w-[calc(100%-2rem)] max-md:[&_.btn]:min-h-11'
        }
        data-bottom-bar={isMobileFirstRun ? '' : undefined}
        busy={isPending}
        {...doubleTapGuard}
      >
        <DialogHeader>
          <DialogTitle className={isMobileFirstRun ? 'break-keep text-lg' : undefined}>
            {isRerun ? '자동배정 재실행' : firstRunTitle}
          </DialogTitle>
          {isRerun && (
            <DialogDescription className="max-md:break-keep max-md:text-sm max-md:text-charcoal-2">
              기존 배정이 다시 계산됩니다. 수동으로 지정한 배정도 갈아엎을 수 있습니다.
            </DialogDescription>
          )}
        </DialogHeader>

        {!isRerun && (
          <DialogDescription asChild className="space-y-3.5 break-keep text-[13px] text-charcoal-2">
            <ul>
              <Notice
                title="응답 받기가 끝나고 다시 열 수 없습니다"
                result="지원자는 시간을 고르거나 바꿀 수 없고, 확정하기 전까지 면접 시간도 더 만들 수 없습니다"
              />
              {droppedTitle && <Notice title={droppedTitle} result="한 명씩 직접 정해 줄 수는 있습니다" />}
              {waitTitle && <Notice title={waitTitle} result="기다리면 더 많은 사람을 배정할 수 있습니다" />}
            </ul>
          </DialogDescription>
        )}

        <DialogFooter>
          <button type="button" onClick={onCancel} disabled={isPending} className="btn btn-ghost btn-sm">
            {isMobileFirstRun && waitTitle ? '더 기다리기' : '취소'}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending}
            className="btn btn-primary btn-sm disabled:opacity-50"
          >
            {isPending && <ButtonSpinner />}
            {isRerun ? '재실행' : isBelowMd ? '시간 정하기' : '배정 실행'}
          </button>
        </DialogFooter>
        <span role="status" className="sr-only">{isPending ? '자동 배정 중' : null}</span>
      </DialogContent>
    </Dialog>
  );
}
