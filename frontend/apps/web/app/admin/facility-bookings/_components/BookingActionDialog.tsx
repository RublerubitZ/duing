'use client';

import { useState } from 'react';
import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { CONFIRM_DIALOG_MOBILE_CLASS, useJustOpenedOnMobile } from '../../_lib/confirmDialogMobile';

type Props = {
  open: boolean;
  title: string;
  description: string;
  reasonLabel: string | null; // null = 사유 입력 없는 확인만(승인·수동 확정)
  initialReason?: string; // 충돌 패널 → 거절 바로가기의 사유 프리필(개편 스펙 §3) — 수정 가능
  isPending: boolean;
  errorMessage: string | null;
  destructive: boolean;
  onConfirm: (reason: string) => void;
  onClose: () => void;
};

export function BookingActionDialog({
  open,
  title,
  description,
  reasonLabel,
  initialReason,
  isPending,
  errorMessage,
  destructive,
  onConfirm,
  onClose,
}: Props) {
  const [reason, setReason] = useState(initialReason ?? '');
  const { requestClose, closeDialogs } = useFormModalClose({
    isDirty: reason !== (initialReason ?? ''),
    isSaving: isPending,
    onClose,
    isRadixDialog: true,
  });
  // 상세 아래 고정 버튼을 두 번 두드렸을 때 두 번째 누름이 확정·돌아가기·창 바깥에 떨어질 수 있다.
  const justOpened = useJustOpenedOnMobile();
  const reasonInvalid = reasonLabel !== null && (reason.trim().length === 0 || reason.trim().length > 500);
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) requestClose();
      }}
    >
      <DialogContent
        className={`w-[calc(100%-2rem)] rounded-[22px] ${CONFIRM_DIALOG_MOBILE_CLASS}`}
        busy={isPending}
        onPointerDownOutside={(event) => {
          if (justOpened()) event.preventDefault();
        }}
        aria-describedby={undefined}
      >
        <DialogTitle className="text-[21px] font-extrabold leading-snug text-ink-deep">{title}</DialogTitle>
        <p className="text-sm text-charcoal-2">{description}</p>
        {reasonLabel !== null && (
          <textarea
            aria-label={reasonLabel}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
            maxLength={500}
            rows={3}
            placeholder={`${reasonLabel}을(를) 입력해주세요 (500자 이내)`}
            className="w-full rounded-[10px] border border-field bg-paper px-3 py-2.5 text-sm"
          />
        )}
        {errorMessage && (
          <p role="alert" className="rounded-md bg-coral/5 px-3 py-2 text-xs text-coral-deep">
            {errorMessage}
          </p>
        )}
        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={isPending}
            onClick={() => {
              if (!justOpened()) requestClose();
            }}
          >
            돌아가기
          </button>
          <button
            type="button"
            className={`btn btn-sm ${destructive ? 'rounded-[10px] btn-danger disabled:opacity-50' : 'btn-primary'}`}
            disabled={isPending || reasonInvalid}
            onClick={() => {
              if (!justOpened()) onConfirm(reason.trim());
            }}
          >
            {isPending && <ButtonSpinner />}
            {title}
          </button>
        </div>
        {closeDialogs}
        <span role="status" className="sr-only">{isPending ? `${title} 중` : null}</span>
      </DialogContent>
    </Dialog>
  );
}
