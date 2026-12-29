'use client';

import type { ClubDayOfWeek } from '@duing/types';

import { cn } from '../../../../../_lib/cn';

const DAYS: { value: ClubDayOfWeek; label: string }[] = [
  { value: 'MONDAY',    label: '월' },
  { value: 'TUESDAY',   label: '화' },
  { value: 'WEDNESDAY', label: '수' },
  { value: 'THURSDAY',  label: '목' },
  { value: 'FRIDAY',    label: '금' },
  { value: 'SATURDAY',  label: '토' },
  { value: 'SUNDAY',    label: '일' },
];

type Props = {
  value: ClubDayOfWeek[];
  onChange: (next: ClubDayOfWeek[]) => void;
  disabled?: boolean;
};

export function ActiveDaysToggle({ value, onChange, disabled = false }: Props) {
  function toggle(day: ClubDayOfWeek) {
    if (value.includes(day)) {
      onChange(value.filter((existing) => existing !== day));
    } else {
      onChange([...value, day]);
    }
  }

  return (
    // 좁은 휴대폰(380px 미만, 총동연 수정 폼은 412px 미만)에서는 카드 안쪽 폭이 일곱 칸보다 좁다 — 한 줄을 지키며 원을 같은 비율로 줄이고, 누르는 범위는 사이 틈까지 채운다(아래 입력칸은 덮지 않게 줄 간격 8px 까지만).
    <div className="flex min-w-0 gap-1.5">
      {DAYS.map((day) => {
        const selected = value.includes(day.value);
        return (
          <button
            key={day.value}
            type="button"
            aria-label={day.label}
            aria-pressed={selected}
            disabled={disabled}
            onClick={() => toggle(day.value)}
            className={cn(
              'tap-44 aspect-square w-9 min-w-0 rounded-full border text-[13px] font-medium transition-colors max-md:before:-inset-x-1 max-md:before:bottom-[max(-9px,calc(50%-22px))]',
              selected
                ? 'bg-ink border-ink text-paper'
                : 'bg-white border-line text-charcoal-2 hover:border-ink hover:text-ink',
            )}
          >
            {day.label}
          </button>
        );
      })}
    </div>
  );
}
