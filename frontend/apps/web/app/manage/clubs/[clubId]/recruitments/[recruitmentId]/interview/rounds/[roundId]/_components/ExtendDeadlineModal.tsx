'use client';

import { useState } from 'react';

import { MOBILE_SHEET_DIALOG_CLASS } from '@/app/_components/ActionSheet';
import { cn } from '@/app/_lib/cn';
import { useDoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import { ButtonSpinner } from '@/components/loading/Spinner';

// 마감 연장 모달 — COLLECTING 한정. 연장만 가능(단축 거부)하며 서버 거부 메시지는 모달 내부에 노출.

type ExtendDeadlineModalProps = {
  currentDeadline: string | null;
  /** 아직 답하지 않은 사람 수 — 모바일은 연장하면서 이 사람들에게 다시 알릴 수 있다. */
  pendingCount: number;
  onSave: (deadline: string, shouldRemind: boolean) => void;
  onCancel: () => void;
  isPending: boolean;
  /** 단축 거부 등 서버 에러 — 모달 내부에 표시 (전역 피드백으로 빠지지 않게) */
  errorMessage: string | null;
};

export function ExtendDeadlineModal({
  currentDeadline,
  pendingCount,
  onSave,
  onCancel,
  isPending,
  errorMessage,
}: ExtendDeadlineModalProps) {
  const doubleTapGuard = useDoubleTapGuard();
  const isBelowMd = useIsBelowMd();
  const [newDeadline, setNewDeadline] = useState(currentDeadline ?? '');
  const [isRemindChecked, setIsRemindChecked] = useState(true);
  const canRemind = isBelowMd && pendingCount > 0;
  const shouldRemind = canRemind && isRemindChecked;

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
    >
      <DialogContent
        className={cn('max-w-sm', MOBILE_SHEET_DIALOG_CLASS, 'max-md:overflow-y-auto')}
        data-bottom-bar=""
        aria-describedby={undefined}
        busy={isPending}
        {...doubleTapGuard}
      >
        <DialogHeader>
          <DialogTitle className="max-md:text-lg">마감 연장</DialogTitle>
        </DialogHeader>

        <p className="rounded-md border border-warm/40 bg-warm/10 px-3 py-2 text-sm text-warm-deep">
          마감 일시는 현재보다 연장만 가능합니다.
        </p>
        <div>
          <label htmlFor="extend-deadline" className="block text-sm font-medium text-charcoal-2">
            {isBelowMd ? '새 마감' : '마감 일시'}
          </label>
          <input
            id="extend-deadline"
            type="datetime-local"
            value={newDeadline}
            onChange={(event) => setNewDeadline(event.target.value)}
            className="mt-1 w-full rounded-md border border-field bg-paper px-3 py-1.5 text-sm text-charcoal transition-colors max-md:min-h-11 focus-visible:border-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
          />
        </div>
        {canRemind && (
          <label className="flex min-h-14 cursor-pointer items-center justify-between gap-3">
            <span className="min-w-0 break-keep text-[13px] text-charcoal-2">
              <span className="block text-[15px] font-semibold text-ink-deep">
                아직 답하지 않은 {pendingCount}명에게 알리기
              </span>{' '}
              새 마감 시각을 함께 보냅니다
            </span>
            <input
              type="checkbox"
              checked={isRemindChecked}
              onChange={(event) => setIsRemindChecked(event.target.checked)}
              disabled={isPending}
              className="h-5 w-5 shrink-0 accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            />
          </label>
        )}
        {errorMessage && (
          <div role="alert" className="rounded-md border border-coral/20 bg-coral/5 px-3 py-2 text-sm text-coral-deep">
            {errorMessage}
          </div>
        )}

        <DialogFooter>
          <button type="button" onClick={onCancel} disabled={isPending} className="btn btn-ghost btn-sm">
            취소
          </button>
          <button
            type="button"
            onClick={() => newDeadline && onSave(newDeadline, shouldRemind)}
            disabled={isPending || !newDeadline}
            className="btn btn-primary btn-sm disabled:opacity-50"
          >
            {isPending && <ButtonSpinner />}
            {!isBelowMd ? '저장' : shouldRemind ? '연장하고 알리기' : '연장하기'}
          </button>
        </DialogFooter>
        <span role="status" className="sr-only">{isPending ? '마감 연장 저장 중' : null}</span>
      </DialogContent>
    </Dialog>
  );
}
