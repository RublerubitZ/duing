'use client';

import type { ReactNode } from 'react';

import { REGISTRATION_CHECKBOX_CLASS } from './fieldStyles';
import { registrationFieldId } from '../_lib/registrationForm';

type Props = {
  fieldKey: string;
  label: ReactNode;
  checked: boolean;
  error?: string;
  onCheckedChange: (checked: boolean) => void;
  onBlur: () => void;
  /** 줄 오른쪽 보조 요소(처리방침 '내용 보기' 링크 등). */
  trailing?: ReactNode;
};

export function CheckboxRow({ fieldKey, label, checked, error, onCheckedChange, onBlur, trailing }: Props) {
  const inputId = registrationFieldId(fieldKey);
  const errorId = `${inputId}-error`;
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={inputId} className="flex min-h-11 cursor-pointer items-center gap-2.5">
          <input
            id={inputId}
            type="checkbox"
            checked={checked}
            onChange={(event) => onCheckedChange(event.target.checked)}
            onBlur={onBlur}
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            className={REGISTRATION_CHECKBOX_CLASS}
          />
          <span className="text-sm text-charcoal">{label}</span>
        </label>
        {trailing}
      </div>
      {error && (
        <p id={errorId} className="pl-[26px] text-xs text-coral-deep">
          {error}
        </p>
      )}
    </div>
  );
}
