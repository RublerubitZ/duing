import { cn } from '@/app/_lib/cn';
import type { AssemblyRecord, AssemblyStep } from '../_lib/assemblyProgress';

/** 총회가 어디까지 왔는지 — 지난 단계는 채우고 지금 단계는 굵게 보인다. 아래에는 지난 일을 시각과 함께 적는다. */
export function AssemblyProgress({
  steps,
  records,
}: {
  steps: AssemblyStep[];
  records: AssemblyRecord[];
}) {
  return (
    <section aria-labelledby="assembly-progress" className="card p-4 md:p-6">
      <h2 id="assembly-progress" className="text-[17px] md:text-[20px]">
        진행 단계
      </h2>
      <ol className="mt-3 grid grid-cols-[repeat(auto-fit,minmax(2.75rem,1fr))] gap-x-1.5 gap-y-3">
        {steps.map((step) => (
          <li
            key={step.label}
            aria-current={step.isCurrent ? 'step' : undefined}
            className={cn(
              'min-w-0 break-keep text-center text-[13px] leading-snug',
              step.isCurrent
                ? 'font-bold text-ink-deep'
                : step.isReached
                  ? 'text-charcoal'
                  : 'text-charcoal-3',
            )}
          >
            <span
              aria-hidden
              className={cn(
                'mb-2 block h-1.5 rounded-full forced-colors:border',
                step.isReached ? 'bg-ink forced-colors:bg-[Highlight]' : 'bg-graysoft',
              )}
            />
            {step.label}
            {step.detail && <span className="block">{step.detail}</span>}
            {!step.isReached && <span className="sr-only"> (아직)</span>}
          </li>
        ))}
      </ol>
      {records.length > 0 && (
        <>
          <h3 className="mt-5 border-t border-line pt-4 text-[15px]">총회 기록</h3>
          <ol className="mt-2 space-y-1.5 text-[15px]">
            {records.map(({ time, label }) => (
              <li key={label} className="flex gap-4">
                <span className="w-12 shrink-0 font-bold tabular-nums text-ink">{time}</span>
                <span className="min-w-0 break-keep text-charcoal">{label}</span>
              </li>
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
