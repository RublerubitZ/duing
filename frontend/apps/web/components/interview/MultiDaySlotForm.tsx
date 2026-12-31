'use client';

import { useId, useState, type ComponentProps, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { addDaysIso } from '@duing/hooks';
import { kstDateString, todayKstDateString } from '@duing/hooks/datetime';

import { bookingDateLabel } from '@/app/_lib/bookingDisplay';
import { cn } from '@/app/_lib/cn';

import { weekDates, type MultiDaySlotInput } from './_utils/slotPlan';

type Props = {
  /** 만들기 버튼은 화면 아래 고정 줄에 있다 — 그 버튼이 이 폼을 가리킨다. */
  formId: string;
  value: MultiDaySlotInput;
  onChange: (next: MultiDaySlotInput) => void;
  /** 처음 보이는 주를 정한다 — 응답을 다 받은 다음 날부터 면접을 본다. */
  availabilityDeadline: string | null;
  skippedCount: number;
  errorMessage: string | null;
  onSubmit: () => void;
};

const WEEKDAY_LABELS = ['월', '화', '수', '목', '금', '토', '일'];
const monthLabel = (date: string) => `${Number(date.slice(5, 7))}월`;

/** 모바일(768px 미만)의 면접 시간 폼 — 여러 날을 고르고 시간은 한 번만 적는다. */
export function MultiDaySlotForm({
  formId,
  value,
  onChange,
  availabilityDeadline,
  skippedCount,
  errorMessage,
  onSubmit,
}: Props) {
  const daysLabelId = useId();
  const today = todayKstDateString(new Date());
  // 넘기기 전에는 마감을 따라간다 — 2단계에서 고친 마감이 이 화면이 뜬 뒤에 도착할 수 있다.
  const [movedWeek, setMovedWeek] = useState<string | null>(null);
  const dayAfterDeadline = availabilityDeadline ? addDaysIso(kstDateString(availabilityDeadline), 1) : null;
  const firstWeek = dayAfterDeadline && dayAfterDeadline >= today ? dayAfterDeadline : addDaysIso(today, 1);
  const week = weekDates(movedWeek ?? firstWeek);
  const [monday = firstWeek] = week;
  const isPreviousWeekPast = addDaysIso(monday, -1) < today;
  const moveWeek = (days: number) => setMovedWeek(addDaysIso(movedWeek ?? firstWeek, days));

  const toggleDate = (date: string) =>
    onChange({
      ...value,
      dates: value.dates.includes(date) ? value.dates.filter((picked) => picked !== date) : [...value.dates, date],
    });

  return (
    <form
      id={formId}
      // 잘못 적은 까닭은 폼 아래에 한 번에 적는다 — 브라우저 말풍선은 날 고르기를 모른다.
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        onSubmit();
      }}
      className="card space-y-4 p-4"
    >
      <div role="group" aria-labelledby={daysLabelId}>
        <div className="flex items-baseline justify-between gap-3">
          <p id={daysLabelId} className="text-[13px] font-medium text-charcoal-2">
            면접 보는 날
          </p>
          <span role="status" className="text-[13px] font-semibold text-ink">
            {value.dates.length > 0 && `${value.dates.length}일 고름`}
          </span>
        </div>
        <p className="break-keep text-[13px] text-charcoal-3">여러 날을 한 번에 고를 수 있습니다</p>

        <div className="-mx-2 mt-1 flex items-center justify-between">
          <WeekButton label="이전 주" isUnavailable={isPreviousWeekPast} onSelect={() => moveWeek(-7)}>
            <ChevronLeft size={20} aria-hidden />
          </WeekButton>
          <p aria-live="polite" className="text-[15px] font-semibold text-ink-deep">
            {[...new Set(week.map(monthLabel))].join(' ~ ')}
            <span className="sr-only">{bookingDateLabel(monday)}부터 한 주</span>
          </p>
          <WeekButton label="다음 주" onSelect={() => moveWeek(7)}>
            <ChevronRight size={20} aria-hidden />
          </WeekButton>
        </div>
        {/* 누르는 칸은 빈틈없이 붙이고 보이는 칸만 띄운다. 360px 미만은 카드 안쪽 여백까지 써서 누르는 폭을 최대로 둔다. */}
        <div className="-mx-2 grid grid-cols-7 max-[359px]:-mx-4">
          {week.map((date, index) => {
            const isPicked = value.dates.includes(date);
            return (
              <button
                key={date}
                type="button"
                aria-label={bookingDateLabel(date)}
                aria-pressed={isPicked}
                disabled={date < today}
                onClick={() => toggleDate(date)}
                className="group h-14 px-0.5 focus:outline-none disabled:opacity-40"
              >
                <span
                  className={cn(
                    'grid h-full place-content-center rounded-md text-base font-semibold leading-tight transition-colors forced-colors:border group-focus-visible:outline group-focus-visible:outline-2 group-focus-visible:outline-offset-1 group-focus-visible:outline-ink',
                    isPicked ? 'bg-ink text-paper' : 'bg-graysoft text-charcoal-2',
                  )}
                >
                  <span className="block text-xs font-normal">{WEEKDAY_LABELS[index]}</span>
                  {Number(date.slice(8))}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <Field
          label="시작"
          type="time"
          value={value.startTime}
          onChange={(event) => onChange({ ...value, startTime: event.target.value })}
        />
        <Field
          label="끝"
          type="time"
          value={value.endTime}
          onChange={(event) => onChange({ ...value, endTime: event.target.value })}
        />
        <Field
          label="한 번에 몇 분"
          type="number"
          inputMode="numeric"
          min={5}
          max={240}
          value={value.durationMinutes}
          onChange={(event) => onChange({ ...value, durationMinutes: event.target.value })}
        />
        <Field
          label="한 번에 몇 명"
          type="number"
          inputMode="numeric"
          min={1}
          max={20}
          value={value.capacity}
          onChange={(event) => onChange({ ...value, capacity: event.target.value })}
        />
      </div>

      {skippedCount > 0 && (
        <p className="break-keep text-[13px] text-charcoal-2">이미 있는 시간 {skippedCount}개는 빼고 만듭니다</p>
      )}
      {errorMessage && (
        <div
          role="alert"
          className="break-keep rounded-md border border-coral/40 bg-coral/10 px-3 py-2 text-sm text-coral-deep"
        >
          {errorMessage}
        </div>
      )}
    </form>
  );
}

function Field({ label, ...inputProps }: { label: string } & ComponentProps<'input'>) {
  return (
    <label className="block min-w-0">
      <span className="block text-[13px] font-medium text-charcoal-2">{label}</span>
      <input
        {...inputProps}
        className="mt-1 min-h-11 w-full min-w-0 rounded-md border border-field px-3 py-1 text-sm focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15"
      />
    </label>
  );
}

/** 끝에 닿은 버튼은 disabled 대신 aria-disabled 로 끈다 — 포커스가 사라지지 않게. */
function WeekButton({
  label,
  isUnavailable = false,
  onSelect,
  children,
}: {
  label: string;
  isUnavailable?: boolean;
  onSelect: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      aria-disabled={isUnavailable || undefined}
      onClick={() => {
        if (!isUnavailable) onSelect();
      }}
      className="grid h-11 w-11 place-items-center rounded-full text-charcoal-2 hover:bg-graysoft focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-ink aria-disabled:cursor-not-allowed aria-disabled:opacity-40"
    >
      {children}
    </button>
  );
}
