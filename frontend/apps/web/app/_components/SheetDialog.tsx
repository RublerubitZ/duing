'use client';

import type { ReactNode } from 'react';
import { X } from 'lucide-react';

import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';
import {
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';

/**
 * 가운데 Dialog 를 768px 미만에서만 화면 바닥에 붙는 시트로 옮기는 자리·모서리 클래스.
 * transform-none: 0 만큼 옮긴 transform 도 안쪽 fixed 확인 창(납부 기록 취소)을 시트에 가둔다.
 */
export const SHEET_DIALOG_CLASS =
  'max-md:inset-x-0 max-md:bottom-0 max-md:top-auto max-md:max-w-none max-md:transform-none max-md:rounded-b-none max-md:rounded-t-xl max-md:border-x-0 max-md:border-b-0 max-md:data-[state=open]:zoom-in-100';

type SheetDialogContentProps = {
  title: ReactNode;
  description: ReactNode;
  /** 요청이 나가 있는 동안 닫기를 막는다(DialogContent busy). */
  busy: boolean;
  descriptionClassName?: string;
  /** 닫힌 뒤 초점을 직접 옮길 때 — 옮겼으면 event.preventDefault() 를 부른다. */
  onCloseAutoFocus?: (event: Event) => void;
  children: ReactNode;
};

/**
 * 콘솔 폼 창의 공용 틀 — 768px 이상은 가운데 창, 미만은 아래에서 올라오는 시트.
 *
 * Sheet 와 Dialog 를 폭에 따라 갈아 끼우면 폰을 눕혀 768px 를 넘는 순간 폼이 다시 마운트돼 입력이 사라진다 →
 * 같은 Dialog 를 CSS 로만 옮긴다. 아래로 밀어 닫기는 입력 중 실수로 닫히므로 넣지 않는다.
 */
export function SheetDialogContent({
  title,
  description,
  busy,
  descriptionClassName,
  onCloseAutoFocus,
  children,
}: SheetDialogContentProps) {
  const isBelowMd = useIsBelowMd();
  return (
    <DialogContent
      busy={busy}
      onCloseAutoFocus={onCloseAutoFocus}
      // 토스트가 시트 위로 비켜 뜬다 — 앞 작업의 결과 토스트가 항목·버튼을 덮으면, 그 자리를 누른 것이 바깥 누름이 되어 시트가 닫힌다.
      data-bottom-bar=""
      // scroll-p*: 오류 칸으로 초점이 갈 때 위아래에 붙은 줄에 가려지지 않게 한다.
      className={cn(
        SHEET_DIALOG_CLASS,
        'max-w-md max-md:block max-md:max-h-[90dvh] max-md:scroll-pb-[calc(6rem+env(safe-area-inset-bottom))] max-md:scroll-pt-20 max-md:overflow-y-auto max-md:overscroll-contain max-md:p-0 max-md:data-[state=open]:slide-in-from-bottom',
      )}
    >
      {/* 모바일에서는 머리말 상자를 풀어야 제목 줄이 시트 전체를 기준으로 붙는다. */}
      <DialogHeader className="max-md:contents">
        <div className="md:contents max-md:sticky max-md:top-0 max-md:z-20 max-md:flex max-md:items-center max-md:justify-between max-md:gap-3 max-md:bg-card max-md:pl-5 max-md:pr-2 max-md:pt-3">
          <DialogTitle className="max-md:min-w-0 max-md:break-words max-md:text-lg">{title}</DialogTitle>
          {isBelowMd && (
            <DialogClose
              disabled={busy}
              aria-label="창 닫기"
              className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-charcoal-3 transition-colors hover:bg-graysoft hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink disabled:opacity-50"
            >
              <X size={18} aria-hidden />
            </DialogClose>
          )}
        </div>
        <DialogDescription
          className={cn('max-md:px-5 max-md:pb-4 max-md:text-sm max-md:text-charcoal-2', descriptionClassName)}
        >
          {description}
        </DialogDescription>
      </DialogHeader>

      {/* space-y 가 아니라 gap — space-y 는 안쪽 fixed 확인 창에도 위 여백을 얹는다. 아래 여백은 버튼 줄이 있으면 그 줄이 갖는다. */}
      <div className="md:contents max-md:flex max-md:flex-col max-md:gap-4 max-md:px-5 max-md:pb-[calc(1.25rem+env(safe-area-inset-bottom))] max-md:has-[[data-sheet-dialog-footer]]:pb-0">
        {children}
      </div>
    </DialogContent>
  );
}

type SheetDialogFooterProps = {
  /** 보내는 중에 스크린리더로 알릴 문구 — 없으면 null. */
  status: string | null;
  className?: string;
  children: ReactNode;
};

/** 창의 취소·실행 버튼 줄 — 모바일에서는 시트 바닥에 붙어 늘 보인다. */
export function SheetDialogFooter({ status, className, children }: SheetDialogFooterProps) {
  return (
    <DialogFooter
      data-sheet-dialog-footer=""
      className={cn(
        'max-md:sticky max-md:bottom-0 max-md:z-20 max-md:-mx-5 max-md:border-t max-md:border-line max-md:bg-card max-md:px-5 max-md:pb-[calc(0.75rem+env(safe-area-inset-bottom))] max-md:pt-3 max-md:[&>button:last-of-type]:flex-[1.4] max-md:[&>button]:min-h-11 max-md:[&>button]:flex-1',
        className,
      )}
    >
      {children}
      {/* 줄 밖에 두면 형제 간격(space-y)까지 얹혀 시트 스크롤 끝에 빈칸이 생긴다. */}
      <span role="status" className="sr-only">{status}</span>
    </DialogFooter>
  );
}
