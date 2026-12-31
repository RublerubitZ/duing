'use client';

import type { SubmissionBatchSummary } from '@duing/types';
import { cn } from '@/app/_lib/cn';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { CONFIRM_DIALOG_MOBILE_CLASS } from '../../../_lib/confirmDialogMobile';

type Props = {
  batch: SubmissionBatchSummary | null;
  isPending: boolean;
  onConfirm: () => void;
  onClose: () => void;
  /** 처리한 줄이 목록에서 사라질 때 초점을 옮길 곳이 있으면 준다. */
  onCloseAutoFocus?: (event: Event) => void;
};

/**
 * 제출 목록 취소 확인(스펙 v3 §7.3) — 되돌릴 수 없는 파괴적 조작이라 CancelBookingDialog 전례처럼
 * 결과를 3문단으로 나눠 안내한다(사용 불가 → 예약 원복 → 되돌릴 수 없음). open 은 batch 유무로 파생.
 */
export function BatchCancelDialog({ batch, isPending, onConfirm, onClose, onCloseAutoFocus }: Props) {
  return (
    <Dialog open={batch !== null} onOpenChange={(nextOpen) => { if (!nextOpen && !isPending) onClose(); }}>
      <DialogContent
        busy={isPending}
        data-bottom-bar=""
        className={cn('w-[calc(100%-2rem)] max-w-sm rounded-[22px]', CONFIRM_DIALOG_MOBILE_CLASS)}
        aria-describedby={undefined}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        <DoubleTapGuard />
        <DialogTitle className="text-[21px] font-extrabold leading-snug text-ink-deep">제출 목록을 취소할까요?</DialogTitle>
        <p className="text-sm text-charcoal-2">취소하면 이 제출 목록은 사용할 수 없게 됩니다.</p>
        <p className="text-sm text-charcoal-2">
          {"담긴 예약은 다시 '미제출 예약' 목록으로 돌아갑니다."}
        </p>
        <p className="text-xs text-charcoal-3">이 작업은 되돌릴 수 없습니다. CSV 는 취소 후에도 다시 받을 수 있어요.</p>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn btn-ghost" disabled={isPending} onClick={onClose}>
            돌아가기
          </button>
          <button
            type="button"
            className="btn rounded-[10px] btn-danger disabled:opacity-50"
            disabled={isPending}
            onClick={onConfirm}
          >
            {isPending && <ButtonSpinner />}제출 목록 취소
          </button>
        </div>
        <span role="status" className="sr-only">{isPending ? '제출 목록 취소 중' : null}</span>
      </DialogContent>
    </Dialog>
  );
}
