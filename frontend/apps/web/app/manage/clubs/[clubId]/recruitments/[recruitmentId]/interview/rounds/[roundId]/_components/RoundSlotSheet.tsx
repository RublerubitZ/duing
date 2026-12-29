'use client';

import { useState, type FormEvent } from 'react';

import type { InterviewRoundDetailSlot } from '@duing/types';

import { formatSlotRange } from '@/components/interview/_utils/localDateTime';
import { ButtonSpinner } from '@/components/loading/Spinner';

import { RoundActionItem, RoundActionSheet } from './RoundActionSheet';

type Props = {
  slot: InterviewRoundDetailSlot;
  isSaving: boolean;
  /** 정원 저장·삭제 실패 — 시트를 둔 채 안에서 알린다. */
  errorMessage: string | null;
  onSaveCapacity: (capacity: number) => void;
  onDelete: () => void;
  onClose: () => void;
};

/** 모바일 면접 슬롯의 ⋯ 시트 — 정원을 고치거나 슬롯을 지운다. */
export function RoundSlotSheet({ slot, isSaving, errorMessage, onSaveCapacity, onDelete, onClose }: Props) {
  // 글자로 들고 있어야 지우고 다시 적을 수 있다.
  const [capacityText, setCapacityText] = useState(String(slot.capacity));
  const capacity = Number(capacityText);
  const canSave = Number.isInteger(capacity) && capacity >= 1;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (canSave && !isSaving) onSaveCapacity(capacity);
  }

  return (
    <RoundActionSheet
      title={formatSlotRange(slot.startTime, slot.endTime)}
      description={`선택 ${slot.selectedCount} · 배정 ${slot.assignedCount}`}
      busy={isSaving}
      onClose={onClose}
    >
      {errorMessage && (
        <p role="alert" className="break-keep rounded-md bg-coral/5 px-3 py-2 text-sm text-coral-deep [overflow-wrap:anywhere]">
          {errorMessage}
        </p>
      )}
      <form onSubmit={handleSubmit}>
        <label htmlFor="slot-capacity" className="block text-[13px] font-medium text-charcoal-2">
          정원 (명)
        </label>
        <div className="mt-1 flex gap-2">
          <input
            id="slot-capacity"
            type="number"
            inputMode="numeric"
            min={1}
            max={20}
            value={capacityText}
            onChange={(event) => setCapacityText(event.target.value)}
            className="min-h-11 min-w-0 flex-1 rounded-md border border-field px-3 text-base focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15"
          />
          <button type="submit" disabled={!canSave || isSaving} className="btn btn-primary btn-sm min-h-11 disabled:opacity-50">
            {isSaving && <ButtonSpinner />}저장
          </button>
        </div>
      </form>
      <RoundActionItem label="슬롯 삭제" result="지우면 되돌릴 수 없습니다" danger disabled={isSaving} onClick={onDelete} />
    </RoundActionSheet>
  );
}
