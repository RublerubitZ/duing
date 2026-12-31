'use client';

import { useMemo } from 'react';
import { cn } from '@/app/_lib/cn';
import { ApplicantSlotItem } from './ApplicantSlotItem';
import { parseLocalDateTime, uniformSlotMinutes } from './_utils/localDateTime';

// 지원자/지원자(편집) 화면에서 슬롯을 날짜별 그룹 + chip 그리드로 보여주는 공용 picker.
// ApplicantInterviewSlot(구 타입: capacity 포함, openapi generated optional)·
// ApplicantInterviewSelectableSlot(신 타입: selected 포함, required) 를 모두 수용하도록
// 공통 최소 구조를 props 로 선언한다. openapi-generated 타입과의 호환을 위해 optional 허용.

type SlotItem = {
  slotId?: number;
  startTime?: string;
  endTime?: string;
};

type Props = {
  slots: SlotItem[];
  selectedSlotIds: number[];
  onChange: (next: number[]) => void;
  disabled?: boolean;
  minSelected?: number;
  /** 모바일 모양 — 날짜마다 한 번에 고르기 버튼과 시작 시각만 적은 3열 버튼. 고른 수는 보내기 버튼이 보여 준다. */
  isMobile?: boolean;
};

type DateGroup = {
  dateKey: string;
  label: string;
  slots: SlotItem[];
};

export function formatDateLabel(dateKey: string): string {
  // dateKey: `YYYY-MM-DD` → `M월 D일 (요일)`
  const parts = parseLocalDateTime(`${dateKey}T00:00`);
  if (!parts) return dateKey;
  const weekday = ['일', '월', '화', '수', '목', '금', '토'][
    new Date(parts.year, parts.month - 1, parts.day).getDay()
  ];
  return `${parts.month}월 ${parts.day}일 (${weekday})`;
}

export function SlotPickerByDateGroup({
  slots,
  selectedSlotIds,
  onChange,
  disabled = false,
  minSelected = 1,
  isMobile = false,
}: Props) {
  const groups = useMemo<DateGroup[]>(() => {
    const map = new Map<string, SlotItem[]>();
    for (const slot of slots) {
      if (!slot.startTime) continue;
      const dateKey = slot.startTime.slice(0, 10);
      const bucket = map.get(dateKey);
      if (bucket) {
        bucket.push(slot);
      } else {
        map.set(dateKey, [slot]);
      }
    }
    const result: DateGroup[] = [];
    for (const [dateKey, dateSlots] of Array.from(map.entries()).sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      const sorted = dateSlots.slice().sort((a, b) => (a.startTime ?? '').localeCompare(b.startTime ?? ''));
      result.push({ dateKey, label: formatDateLabel(dateKey), slots: sorted });
    }
    return result;
  }, [slots]);

  const selectedSet = useMemo(() => new Set(selectedSlotIds), [selectedSlotIds]);
  const selectedCount = selectedSlotIds.length;
  const meetsMin = selectedCount >= minSelected;

  function handleToggle(slotId: number) {
    if (disabled) return;
    const isSelected = selectedSet.has(slotId);
    const next = isSelected
      ? selectedSlotIds.filter((id) => id !== slotId)
      : [...selectedSlotIds, slotId];
    onChange(next);
  }

  function handleToggleDay(daySlotIds: number[], isAllSelected: boolean) {
    if (disabled) return;
    onChange(
      isAllSelected
        ? selectedSlotIds.filter((id) => !daySlotIds.includes(id))
        : [...selectedSlotIds, ...daySlotIds.filter((id) => !selectedSet.has(id))],
    );
  }

  // 시작 시각만으로 어느 시간인지 가를 수 없으면(길이가 섞임·시작이 같음) 끝까지 적는다.
  const needsEndTime =
    uniformSlotMinutes(slots) === null || new Set(slots.map((slot) => slot.startTime)).size < slots.length;
  const gridTime = !isMobile ? undefined : needsEndTime ? 'range' : 'start';

  if (slots.length === 0) {
    return (
      <p className="rounded-md bg-cream px-3 py-4 text-sm text-charcoal-3">
        선택 가능한 면접 슬롯이 없습니다.
      </p>
    );
  }

  return (
    <div className={isMobile ? undefined : 'space-y-4'}>
      <div
        className={isMobile ? 'sr-only' : 'flex items-center justify-between text-xs'}
        role="status"
        aria-live="polite"
      >
        <span className={meetsMin ? 'text-charcoal-2' : 'text-coral-deep'}>
          {meetsMin
            ? `${selectedCount}개 선택됨`
            : `최소 ${minSelected}개 이상 선택해주세요 (현재 ${selectedCount}개)`}
        </span>
      </div>

      <ul className="space-y-3">
        {groups.map((group) => {
          const daySlotIds = group.slots.flatMap(({ slotId }) => (slotId === undefined ? [] : [slotId]));
          const isDaySelected = daySlotIds.every((slotId) => selectedSet.has(slotId));
          const dayToggleText = isDaySelected ? '모두 해제' : '이 날 모두';
          return (
            <li
              key={group.dateKey}
              className={isMobile ? 'rounded-lg bg-paper px-4 pb-4 pt-1.5' : 'rounded-lg border border-line bg-white p-3'}
            >
              {isMobile ? (
                <div className="flex items-center justify-between gap-2">
                  <p className="text-[15px] font-bold text-ink-deep">{group.label}</p>
                  <button
                    type="button"
                    onClick={() => handleToggleDay(daySlotIds, isDaySelected)}
                    disabled={disabled}
                    aria-label={`${group.label} ${dayToggleText}`}
                    className="-mr-2 min-h-11 px-2 text-[13px] font-semibold text-ink disabled:opacity-50"
                  >
                    {dayToggleText}
                  </button>
                </div>
              ) : (
                <p className="mb-2 text-sm font-semibold text-charcoal">{group.label}</p>
              )}
              <div
                className={isMobile ? cn('grid gap-2', needsEndTime ? 'grid-cols-2' : 'grid-cols-3') : 'flex flex-wrap gap-2'}
                role="group"
                aria-label={`${group.label} 슬롯`}
              >
                {group.slots.map((slot) => {
                  const slotId = slot.slotId;
                  if (slotId === undefined) return null;
                  return (
                    <ApplicantSlotItem
                      key={slotId}
                      slot={{
                        slotId,
                        startTime: slot.startTime ?? '',
                        endTime: slot.endTime ?? '',
                      }}
                      selected={selectedSet.has(slotId)}
                      onToggle={handleToggle}
                      disabled={disabled}
                      gridTime={gridTime}
                    />
                  );
                })}
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
