'use client';

import { formatTimeKst } from '@duing/hooks/datetime';
import { parseLocalDateTime } from '@/components/interview/_utils/localDateTime';

// 지원자가 면접 가능시간을 선택할 때 사용하는 chip 컴포넌트.
// SlotPickerByDateGroup 에서 같은 날짜 묶음 안의 시간 chip 으로 렌더되며,
// 호출부 슬롯 타입(ApplicantInterviewSelectableSlot 등)과 결합하지 않도록
// 공통 최소 구조로 선언한다.
type SlotShape = {
  slotId: number;
  startTime: string;
  endTime: string;
};


type Props = {
  slot: SlotShape;
  selected: boolean;
  onToggle: (slotId: number) => void;
  disabled?: boolean;
  /** 모바일 격자 칸 — 칸을 꽉 채운 큰 버튼에 시작 시각만('start') 또는 시작~끝('range')을 적는다. 읽기 이름은 늘 시작~끝이다. */
  gridTime?: 'start' | 'range';
};

function formatTimeRange(startTime: string | undefined, endTime: string | undefined): string {
  if (!startTime || !endTime) return '';
  const startParts = parseLocalDateTime(startTime);
  const endParts = parseLocalDateTime(endTime);
  if (!startParts || !endParts) return `${startTime} ~ ${endTime}`;
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${pad(startParts.hour)}:${pad(startParts.minute)} ~ ${pad(endParts.hour)}:${pad(endParts.minute)}`;
}

export function ApplicantSlotItem({ slot, selected, onToggle, disabled = false, gridTime }: Props) {
  const slotId = slot.slotId;
  if (slotId === undefined) return null;
  const label = formatTimeRange(slot.startTime, slot.endTime);

  return (
    <button
      type="button"
      aria-label={gridTime === undefined ? undefined : label}
      aria-pressed={selected}
      aria-disabled={disabled}
      disabled={disabled}
      onClick={() => onToggle(slotId)}
      className={[
        gridTime === undefined
          ? // 줄바꿈되는 칩이라 위아래는 줄 간격(8px)의 절반까지만 넓힌다(테두리 1px 을 더한 값).
            'tap-44 max-md:before:-inset-y-[5px] inline-flex items-center justify-center rounded-full border px-3 py-1.5 text-xs font-medium transition-colors'
          : 'min-h-11 rounded-md border text-[15px] font-semibold tabular-nums transition-colors',
        selected
          ? 'border-ink bg-ink text-cream shadow-sm'
          : gridTime === undefined
          ? 'border-line bg-white text-charcoal hover:border-charcoal-3'
          : 'border-field bg-white text-charcoal',
        disabled ? 'cursor-not-allowed opacity-50' : '',
      ].join(' ')}
    >
      {gridTime === 'start' ? formatTimeKst(slot.startTime) : label}
    </button>
  );
}
