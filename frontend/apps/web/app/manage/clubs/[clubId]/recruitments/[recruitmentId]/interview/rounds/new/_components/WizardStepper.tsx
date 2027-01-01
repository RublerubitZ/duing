'use client';

import { cn } from '@/app/_lib/cn';
import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

// wizard 4단계 스텝퍼 — InterviewProgressStepper 패턴 재사용.
// 라운드 생성 wizard 전용 라벨: 대상 선정 / 라운드 정보 / 슬롯 등록 / 검토·발송.

const STEP_LABELS: readonly string[] = ['대상 선정', '라운드 정보', '슬롯 등록', '검토·발송'];

type WizardStep = 1 | 2 | 3 | 4;

type Props = {
  currentStep: WizardStep;
};

export function WizardStepper({ currentStep }: Props) {
  const isBelowMd = useIsBelowMd();

  if (isBelowMd) {
    return (
      <div>
        {/* 눈으로 보는 줄 — 낭독기에는 아래 목록이 네 단계 이름과 지금 단계를 알린다. */}
        <p aria-hidden className="flex items-baseline justify-between gap-3">
          <span className="text-[15px] font-semibold text-ink-deep">{STEP_LABELS[currentStep - 1]}</span>
          <span className="text-[13px] text-charcoal-2">{currentStep} / {STEP_LABELS.length}</span>
        </p>
        <ol aria-label="라운드 생성 진행 단계" className="mt-2 grid grid-cols-4 gap-1.5">
          {STEP_LABELS.map((label, index) => (
            <li
              key={label}
              aria-current={index + 1 === currentStep ? 'step' : undefined}
              className={cn('h-1 rounded-full', index < currentStep ? 'bg-ink' : 'bg-line')}
            >
              <span className="sr-only">{index + 1} {label}</span>
            </li>
          ))}
        </ol>
      </div>
    );
  }

  return (
    <ol className="flex flex-wrap items-center gap-2" aria-label="라운드 생성 진행 단계">
      {STEP_LABELS.map((label, index) => {
        const step = (index + 1) as WizardStep;
        const isActive = step === currentStep;
        const isPast = step < currentStep;
        const tone = isActive
          ? 'border-sky/40 bg-sky/10 text-sky-deep font-semibold'
          : isPast
            ? 'border-line bg-graysoft text-charcoal-2'
            : 'border-line bg-white text-charcoal-3';
        return (
          <li
            key={step}
            aria-current={isActive ? 'step' : undefined}
            className={`flex items-center gap-2 rounded-full border px-3 py-1 text-sm ${tone}`}
          >
            <span className="text-xs">{step}</span>
            <span>{label}</span>
          </li>
        );
      })}
    </ol>
  );
}
