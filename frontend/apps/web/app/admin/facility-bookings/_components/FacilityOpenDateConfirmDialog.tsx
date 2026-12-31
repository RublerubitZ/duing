'use client';

import { cn } from '@/app/_lib/cn';
import { DoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { ButtonSpinner } from '@/components/loading/Spinner';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
} from '@/components/ui/dialog';
import { CONFIRM_DIALOG_MOBILE_CLASS } from '../../_lib/confirmDialogMobile';

type Props = {
  /** 변경 대상 — 시설명 또는 "활성 시설 N개". */
  title: string;
  /** 이전 창("YYYY-MM-DD ~ YYYY-MM-DD" · 마감일 없으면 "YYYY-MM-DD ~ 익월 말일" · "닫힘" · 전체 적용이면 집계). */
  before: string;
  /** 이후 창(같은 표기 또는 "닫힘"). */
  after: string;
  isPending: boolean;
  errorMessage: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * 예약 창(오픈일 ~ 마감일) 변경 확인 다이얼로그 — AdminClubSecuredTargetToggleDialog 전례를 따른다.
 * 예약 창은 그 시설의 신청 가능 여부를 그대로 바꾸고(닫힘이면 신청 불가), 전체 적용은 활성 시설 전부를
 * 한 트랜잭션으로 덮으므로 이전 → 이후를 눈으로 확인시킨 뒤 보낸다.
 */
export function FacilityOpenDateConfirmDialog({
  title,
  before,
  after,
  isPending,
  errorMessage,
  onConfirm,
  onCancel,
}: Props) {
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
        <DoubleTapGuard />
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription className="max-md:break-keep max-md:text-sm max-md:text-charcoal-2">
            예약 창을 <span className="font-medium text-charcoal-2">{before}</span> →{' '}
            <span className="font-medium text-charcoal-2">{after}</span> 로 바꿀까요?
          </DialogDescription>
        </DialogHeader>

        {errorMessage && (
          <p className="rounded-md bg-coral/5 px-3 py-2 text-sm text-coral-deep whitespace-pre-line">{errorMessage}</p>
        )}

        <DialogFooter>
          <button type="button" onClick={onCancel} disabled={isPending} className="btn btn-ghost btn-sm">
            취소
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={isPending}
            className="btn btn-primary btn-sm disabled:opacity-50"
          >
            {isPending && <ButtonSpinner />}확인
          </button>
        </DialogFooter>
        <span role="status" className="sr-only">{isPending ? '오픈일 저장 중' : null}</span>
      </DialogContent>
    </Dialog>
  );
}
