import type { ReactNode } from 'react';

import { cn } from '@/app/_lib/cn';
import { ConsoleCard } from '@/app/admin/_components/ConsoleCard';
import { ButtonSpinner } from '@/components/loading/Spinner';

/** 모바일 글자 크기 16px 는 globals.css 가 강제한다 — 여기서는 높이 44px 만 지킨다. */
export const INPUT_CLASS =
  'min-h-11 w-full min-w-0 rounded-md border border-field bg-paper px-3.5 py-2.5 text-[14px] text-charcoal focus:border-ink focus:outline-none focus:ring-[3px] focus:ring-ink/15 disabled:bg-graysoft';

/** fieldset 은 기본 최소 폭이 내용 폭이라 좁은 화면에서 넘친다 — min-w-0 로 푼다. */
export const FIELDSET_CLASS = 'min-w-0 space-y-4';

export function PanelCard({
  title,
  description,
  action,
  children,
}: {
  title: string;
  description?: string;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <ConsoleCard className="p-4 sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-[17px] font-bold text-ink-deep">{title}</h2>
          {description && (
            <p className="mt-1.5 break-keep text-[13px] text-charcoal-2">{description}</p>
          )}
        </div>
        {action}
      </div>
      {children}
    </ConsoleCard>
  );
}

export function FormMessage({ tone, children }: { tone: 'error' | 'notice'; children: ReactNode }) {
  return (
    <div
      role="alert"
      className={cn(
        'break-keep rounded-md border px-3 py-2 text-[13px]',
        tone === 'error'
          ? 'border-coral/50 bg-coral/10 text-coral-deep'
          : 'border-warm/60 bg-warm/10 text-warm-deep',
      )}
    >
      {children}
    </div>
  );
}

export function FormActions({
  isPending,
  canSave = true,
  cancelLabel,
  onCancel,
}: {
  isPending: boolean;
  canSave?: boolean;
  cancelLabel?: string;
  onCancel?: () => void;
}) {
  return (
    <div className="flex justify-end gap-2">
      {onCancel && (
        <button type="button" onClick={onCancel} disabled={isPending} className="btn btn-ghost">
          {cancelLabel ?? '취소'}
        </button>
      )}
      <button type="submit" disabled={isPending || !canSave} className="btn btn-primary">
        {isPending && <ButtonSpinner />}저장
      </button>
    </div>
  );
}

export function VisibleCheckbox({
  checked,
  onChange,
}: {
  checked: boolean;
  onChange: (next: boolean) => void;
}) {
  return (
    <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm font-semibold text-ink">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="h-5 w-5 accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
      />
      총회 화면에 공개
    </label>
  );
}

export type BadgeTone = 'neutral' | 'positive' | 'waiting' | 'warning';

const BADGE_TONE_CLASS: Record<BadgeTone, string> = {
  neutral: 'bg-paper text-charcoal-2 ring-1 ring-inset ring-line',
  positive: 'bg-sage/10 text-sage-deep',
  waiting: 'bg-warm/10 text-warm-deep',
  warning: 'bg-coral/10 text-coral-deep',
};

export function Badge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return (
    <span
      className={cn(
        'inline-flex shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold',
        BADGE_TONE_CLASS[tone],
      )}
    >
      {children}
    </span>
  );
}

export function RowActions({
  label,
  disabled,
  onEdit,
  onDelete,
}: {
  label: string;
  disabled: boolean;
  onEdit: () => void;
  onDelete: () => void;
}) {
  return (
    <div className="-mr-2 flex shrink-0">
      <button
        type="button"
        aria-label={`${label} 수정`}
        disabled={disabled}
        onClick={onEdit}
        className="btn btn-ghost btn-sm min-h-11"
      >
        수정
      </button>
      <button
        type="button"
        aria-label={`${label} 삭제`}
        disabled={disabled}
        onClick={onDelete}
        className="btn btn-danger-quiet btn-sm min-h-11"
      >
        삭제
      </button>
    </div>
  );
}

export function StatusFilter<TStatus extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: TStatus; label: string }[];
  value: TStatus;
  onChange: (next: TStatus) => void;
}) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap gap-2">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className={cn(
            'btn min-h-11 rounded-full px-4 py-2 text-[13.5px]',
            option.value === value ? 'btn-primary' : 'btn-secondary',
          )}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
