import { cn } from '@/app/_lib/cn';
import type { AssemblyStep } from '../_lib/assemblyProgress';

/** 총회가 어디까지 왔는지 — 지난 단계는 채우고 지금 단계는 굵게 보인다. */
export function AssemblyProgress({ steps }: { steps: AssemblyStep[] }) {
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
    </section>
  );
}
