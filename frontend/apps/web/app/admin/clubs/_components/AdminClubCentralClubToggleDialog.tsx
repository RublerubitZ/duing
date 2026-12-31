'use client';

import { ButtonSpinner } from '@/components/loading/Spinner';
import { cn } from '@/app/_lib/cn';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';

import { CONFIRM_DIALOG_MOBILE_CLASS, useJustOpenedOnMobile } from '../../_lib/confirmDialogMobile';

type Props = {
  clubName: string | null;
  currentValue: boolean;
  isPending: boolean;
  errorMessage: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

export function AdminClubCentralClubToggleDialog({
  clubName,
  currentValue,
  isPending,
  errorMessage,
  onConfirm,
  onCancel,
}: Props) {
  const isJustOpened = useJustOpenedOnMobile();
  if (clubName === null) return null;
  const action = currentValue ? '해제' : '지정';

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !isPending) onCancel();
      }}
    >
      <DialogContent
        className={cn('max-w-sm', CONFIRM_DIALOG_MOBILE_CLASS)}
        busy={isPending}
      >
        <DialogHeader>
          <DialogTitle>중앙동아리 {action}</DialogTitle>
          <DialogDescription>
            <span className="font-medium text-charcoal-2">{clubName}</span> 을(를) 중앙동아리로 {action}하시겠습니까?
          </DialogDescription>
        </DialogHeader>

        {errorMessage && (
          <p role="alert" className="rounded-md bg-coral/5 px-3 py-2 text-sm text-coral-deep">{errorMessage}</p>
        )}

        <DialogFooter>
          <button type="button" onClick={onCancel} disabled={isPending} className="btn btn-ghost btn-sm">
            취소
          </button>
          <button
            type="button"
            onClick={() => {
              if (!isJustOpened()) onConfirm();
            }}
            disabled={isPending}
            className="btn btn-primary btn-sm disabled:opacity-50"
          >
            {isPending && <ButtonSpinner />}확인
          </button>
        </DialogFooter>
        <span role="status" className="sr-only">{isPending ? `중앙동아리 ${action} 중` : null}</span>
      </DialogContent>
    </Dialog>
  );
}
