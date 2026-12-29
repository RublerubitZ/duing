'use client';

import type { ReactNode } from 'react';

import { SHEET_DIALOG_CLASS, SheetDialogContent } from '@/app/_components/SheetDialog';
import { cn } from '@/app/_lib/cn';
import { useDoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { Dialog } from '@/components/ui/dialog';

/** 폼·긴 목록 창을 모바일에서만 아래 시트로 옮긴다 — 데스크탑 창의 구조와 크기는 그대로다. 토스트가 버튼을 덮지 않게 data-bottom-bar 를 함께 단다. */
export const MOBILE_SHEET_DIALOG_CLASS = cn(
  SHEET_DIALOG_CLASS,
  'max-md:max-h-[90dvh] max-md:px-5 max-md:pb-[max(1.25rem,env(safe-area-inset-bottom))] max-md:pt-5 max-md:data-[state=open]:slide-in-from-bottom max-md:[&_.btn]:min-h-11 max-md:[&_.btn]:flex-1',
);

type ActionSheetProps = {
  title: string;
  description: string;
  descriptionClassName?: string;
  busy?: boolean;
  onClose: () => void;
  children: ReactNode;
};

/** 점 세 개(⋯)로 여는 모바일 할 일 시트 — 열릴 때만 마운트한다(두 번 두드리기 막기가 마운트에 기댄다). */
export function ActionSheet({
  title,
  description,
  descriptionClassName,
  busy = false,
  onClose,
  children,
}: ActionSheetProps) {
  useDoubleTapGuard();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <SheetDialogContent title={title} description={description} descriptionClassName={descriptionClassName} busy={busy}>
        {children}
      </SheetDialogContent>
    </Dialog>
  );
}

type ActionItemProps = {
  label: string;
  /** 누르면 무엇이 일어나는지 — 고르기 전에 알 수 있게 적는다. */
  result: string;
  danger?: boolean;
  disabled?: boolean;
  onClick: () => void;
};

/** 할 일 한 줄 — 이름과 누른 결과. */
export function ActionItem({ label, result, danger = false, disabled, onClick }: ActionItemProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className="-mx-3 block min-h-14 rounded-md px-3 py-2.5 text-left outline-none hover:bg-graysoft focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ink disabled:opacity-50"
    >
      <span className={cn('block text-[15px] font-semibold', danger ? 'text-danger' : 'text-ink-deep')}>{label}</span>{' '}
      <span className="mt-0.5 block break-keep text-[13px] text-charcoal-2">{result}</span>
    </button>
  );
}
