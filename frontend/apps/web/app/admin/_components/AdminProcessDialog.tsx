'use client';

import { useState } from 'react';
import type { ReactNode } from 'react';

import { SheetDialogContent, SheetDialogFooter } from '@/app/_components/SheetDialog';
import { useFormModalClose } from '@/app/_lib/useFormModalClose';
import { ButtonSpinner } from '@/components/loading/Spinner';
import { Dialog } from '@/components/ui/dialog';

import { useJustOpenedOnMobile } from '../_lib/confirmDialogMobile';

type ProcessOption<TStatus extends string> = { status: TStatus; label: string; submitLabel: string };

type Props<TStatus extends string> = {
  title: string;
  description: ReactNode;
  /** 받아들이는 결과(처음에 골라 둔다)와 물리는 결과(빨간 버튼) 순서. */
  options: readonly [ProcessOption<TStatus>, ProcessOption<TStatus>];
  /** 메모가 누구에게 보이는지 — 요청한 사람에게 보이는 창만 넘긴다. */
  noteHint?: string;
  /** 보내는 중에 스크린리더로 알릴 문구. */
  pendingLabel: string;
  isPending: boolean;
  errorMessage: string | null;
  onConfirm: (decision: { status: TStatus; actionNote?: string }) => void;
  onCancel: () => void;
};

const ACTION_NOTE_MAX = 1000;
const NOTE_HINT_ID = 'admin-process-note-hint';

const noteCls =
  'w-full rounded-md border border-field bg-paper px-3 py-2 text-sm text-charcoal transition-colors placeholder:text-charcoal-3 focus-visible:border-ink focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring';

/** 신고·홍보 요청·회장 승계의 처리 창 — 결과 둘 중 하나와 메모를 받는다. */
export function AdminProcessDialog<TStatus extends string>({
  title,
  description,
  options,
  noteHint,
  pendingLabel,
  isPending,
  errorMessage,
  onConfirm,
  onCancel,
}: Props<TStatus>) {
  const [accept, decline] = options;
  const [selectedStatus, setSelectedStatus] = useState(accept.status);
  const [actionNote, setActionNote] = useState('');
  const justOpened = useJustOpenedOnMobile();
  const { requestClose, closeDialogs } = useFormModalClose({
    isDirty: actionNote !== '',
    isSaving: isPending,
    onClose: onCancel,
    isRadixDialog: true,
  });
  const selected = selectedStatus === decline.status ? decline : accept;

  const handleSubmit = () => {
    if (justOpened()) return;
    onConfirm({ status: selected.status, actionNote: actionNote.trim() || undefined });
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) requestClose();
      }}
    >
      <SheetDialogContent title={title} description={description} busy={isPending}>
        <fieldset className="space-y-2">
          <legend className="text-xs font-medium text-charcoal-2">처리 결과 선택</legend>
          <div className="flex gap-4 max-md:grid max-md:grid-cols-2 max-md:gap-2">
            {options.map((option) => (
              <label
                key={option.status}
                className="flex cursor-pointer items-center gap-2 text-sm text-charcoal max-md:min-h-12 max-md:rounded-md max-md:border max-md:border-line max-md:px-3.5 max-md:has-[:checked]:border-ink max-md:has-[:checked]:bg-sage-mist max-md:has-[:checked]:font-semibold max-md:has-[:checked]:text-ink max-md:has-[:focus-visible]:ring-2 max-md:has-[:focus-visible]:ring-ink"
              >
                <input
                  type="radio"
                  name="adminProcessStatus"
                  value={option.status}
                  checked={selectedStatus === option.status}
                  onChange={() => setSelectedStatus(option.status)}
                  className="accent-ink"
                />
                {option.label}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-1">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-charcoal-2">처리 메모 (선택)</span>
            <textarea
              value={actionNote}
              aria-describedby={noteHint && NOTE_HINT_ID}
              onChange={(event) => setActionNote(event.target.value.slice(0, ACTION_NOTE_MAX))}
              rows={4}
              placeholder="처리 메모를 입력하세요"
              className={noteCls}
            />
            <p className="text-right text-[11px] text-charcoal-3">
              {actionNote.length} / {ACTION_NOTE_MAX}
            </p>
          </label>
          {/* 안내는 라벨 밖에 두고 설명으로 잇는다 — 라벨 안 요소는 입력란 이름에 섞인다(글자 수 카운터는 기존 구조 그대로). */}
          {noteHint && (
            <p id={NOTE_HINT_ID} className="break-keep text-[11px] text-charcoal-3">
              {noteHint}
            </p>
          )}
        </div>

        {errorMessage && (
          <p role="alert" className="rounded-md bg-coral/5 px-3 py-2 text-sm text-coral-deep">
            {errorMessage}
          </p>
        )}

        <SheetDialogFooter status={isPending ? pendingLabel : null}>
          <button
            type="button"
            onClick={() => {
              // 고정 바의 왼쪽을 두 번 두드리면 두 번째가 여기 떨어져 창이 뜨자마자 닫힌다.
              if (!justOpened()) requestClose();
            }}
            disabled={isPending}
            className="btn btn-ghost btn-sm max-md:border max-md:border-line"
          >
            취소
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            disabled={isPending}
            className={
              selected === accept
                ? 'btn btn-primary btn-sm disabled:opacity-50'
                : 'btn btn-sm btn-danger disabled:opacity-50'
            }
          >
            {isPending && <ButtonSpinner />}
            {selected.submitLabel}
          </button>
        </SheetDialogFooter>
        {closeDialogs}
      </SheetDialogContent>
    </Dialog>
  );
}
