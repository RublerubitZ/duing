import Link from 'next/link';
import type { UseFormRegisterReturn } from 'react-hook-form';

export type ConsentItem = { label: string; value: string };

type Props = {
  id: string;
  items: ReadonlyArray<ConsentItem>;
  error?: string;
  checkbox: UseFormRegisterReturn;
};

/** 개인정보 수집·이용 동의 — 재학생 인증과 졸업생 후원이 같이 쓴다. */
export function ConsentField({ id, items, error, checkbox }: Props) {
  const errorId = `${id}-error`;
  return (
    <div className="rounded-md border border-line p-4">
      <h3 className="type-card-title text-[15px] font-bold text-ink-deep">개인정보 수집·이용 동의 (필수)</h3>
      <dl className="mt-3 space-y-2 text-[13.5px]">
        {items.map((item) => (
          <div key={item.label} className="md:flex md:gap-3">
            <dt className="shrink-0 text-charcoal-3 md:w-20">{item.label}</dt>
            <dd className="break-keep text-charcoal">{item.value}</dd>
          </div>
        ))}
      </dl>
      <Link
        href="/terms#privacy"
        target="_blank"
        className="mt-2 inline-flex min-h-11 items-center text-[13.5px] font-semibold text-ink underline underline-offset-2"
      >
        개인정보 처리방침 보기
      </Link>
      <label className="flex min-h-11 cursor-pointer items-center gap-2.5 text-[15px] font-semibold text-ink-deep">
        <input
          type="checkbox"
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="h-5 w-5 shrink-0 accent-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          {...checkbox}
        />
        개인정보 수집·이용에 동의해요
      </label>
      {error && (
        <p id={errorId} className="text-xs text-coral-deep">
          {error}
        </p>
      )}
    </div>
  );
}
