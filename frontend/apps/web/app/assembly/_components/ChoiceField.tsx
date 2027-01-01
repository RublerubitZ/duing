import type { UseFormRegisterReturn } from 'react-hook-form';

type Props = {
  legend: string;
  /** 값 → 보이는 이름. */
  options: Record<string, string>;
  error: string | undefined;
  radio: UseFormRegisterReturn;
};

/** 하나만 고르는 라디오 묶음 — 칸 전체가 눌린다. */
export function ChoiceField({ legend, options, error, radio }: Props) {
  const errorId = `${radio.name}-error`;
  return (
    <fieldset aria-describedby={errorId}>
      <legend className="mb-1.5 text-sm font-semibold text-ink">
        {legend} <span className="text-coral-deep">*</span>
      </legend>
      <div className="flex flex-wrap gap-2">
        {Object.entries(options).map(([value, label]) => (
          <label
            key={value}
            className="flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-md border border-field px-3 text-[14px] font-semibold text-charcoal has-[:checked]:border-ink has-[:checked]:bg-ink/5 has-[:checked]:text-ink has-[:focus-visible]:outline has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-ink"
          >
            <input type="radio" value={value} className="h-5 w-5 accent-ink outline-none" {...radio} />
            {label}
          </label>
        ))}
      </div>
      <p id={errorId} role="alert" className="mt-1 text-xs text-coral-deep empty:hidden">
        {error}
      </p>
    </fieldset>
  );
}
