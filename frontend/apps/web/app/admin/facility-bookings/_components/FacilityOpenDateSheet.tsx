'use client';

import { useId } from 'react';
import { SheetDialogContent, SheetDialogFooter } from '@/app/_components/SheetDialog';
import { useDoubleTapGuard } from '@/app/_lib/doubleTapGuard';
import { Dialog } from '@/components/ui/dialog';

type Props = {
  title: string;
  description: string;
  /** 탭이 들고 있는 초안 — 시트를 닫아도 적던 날짜가 남는다. */
  draft: { open: string; close: string };
  canSave: boolean;
  /** 지금 열려 있는 시설만 닫을 수 있다. */
  canCloseBooking: boolean;
  /** 저장·닫기 요청이 나가 있는 동안 — 시트도 닫히지 않는다. */
  busy: boolean;
  onChange: (patch: Partial<{ open: string; close: string }>) => void;
  onSave: () => void;
  onCloseBooking: () => void;
  onClose: () => void;
};

const DATE_INPUT_CLASS =
  'min-h-11 w-full min-w-0 rounded-[10px] border border-field bg-paper px-3 text-charcoal';

/** 모바일(768px 미만) 시설 한 곳의 예약 창 — 열릴 때만 마운트한다(두 번 두드리기 막기가 마운트에 기댄다). */
export function FacilityOpenDateSheet({
  title,
  description,
  draft,
  canSave,
  canCloseBooking,
  busy,
  onChange,
  onSave,
  onCloseBooking,
  onClose,
}: Props) {
  useDoubleTapGuard();
  const closeHintId = useId();
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !busy) onClose();
      }}
    >
      <SheetDialogContent title={title} description={description} busy={busy}>
        <label className="grid min-w-0 gap-1">
          <span className="text-[13px] font-semibold text-charcoal-2">오픈일</span>
          <input
            type="date"
            value={draft.open}
            onChange={(event) => onChange({ open: event.target.value })}
            className={DATE_INPUT_CLASS}
          />
        </label>
        <div>
          <label className="grid min-w-0 gap-1">
            <span className="text-[13px] font-semibold text-charcoal-2">마감일 (선택)</span>
            <input
              type="date"
              value={draft.close}
              aria-describedby={closeHintId}
              onChange={(event) => onChange({ close: event.target.value })}
              className={DATE_INPUT_CLASS}
            />
          </label>
          <p id={closeHintId} className="mt-1 text-xs text-charcoal-3">
            비워 두면 익월 말일까지 신청을 받아요.
          </p>
        </div>
        <SheetDialogFooter status={null}>
          {canCloseBooking && (
            <button type="button" className="btn btn-danger-quiet btn-sm" disabled={busy} onClick={onCloseBooking}>
              예약 닫기
            </button>
          )}
          <button type="button" className="btn btn-primary btn-sm" disabled={busy || !canSave} onClick={onSave}>
            저장
          </button>
        </SheetDialogFooter>
      </SheetDialogContent>
    </Dialog>
  );
}
