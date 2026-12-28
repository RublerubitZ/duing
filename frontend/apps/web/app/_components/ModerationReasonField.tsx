'use client';

import { useId } from 'react';

type Props = {
  value: string;
  onChange: (next: string) => void;
  /** 사유가 누구에게 어떻게 전해지는지 — 조치마다 다르다. */
  hint: string;
};

/** 총동연이 동아리 행사·배너를 고치거나 내리거나 지울 때 적는 사유(필수, 200자). 비었는지는 호출부가 확인 버튼을 잠가 막는다. */
export function ModerationReasonField({ value, onChange, hint }: Props) {
  const reasonId = useId();
  const hintId = useId();
  return (
    <div className="space-y-1">
      <label htmlFor={reasonId} className="block text-sm font-semibold text-ink">
        사유 <span className="text-coral-deep">*</span>
      </label>
      <textarea
        id={reasonId}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        rows={3}
        maxLength={200}
        required
        aria-describedby={hintId}
        className="w-full resize-none rounded-xl border border-field px-4 py-3 text-sm outline-none focus:border-ink focus:ring-1 focus:ring-ink"
      />
      <p id={hintId} className="break-keep text-xs text-charcoal-3">{hint} (200자까지)</p>
    </div>
  );
}
