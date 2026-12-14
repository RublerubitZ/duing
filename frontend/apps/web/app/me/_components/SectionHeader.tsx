import type { ReactNode, Ref } from 'react';

type Props = {
  title: string;
  hint?: string;
  extra?: ReactNode;
  /** 다시 시도가 성공해 누른 버튼이 사라지면 포커스를 받을 제목(useRetrySuccessFocus, #1776) — 주면 tabIndex -1 로 둔다. */
  headingRef?: Ref<HTMLHeadingElement>;
};

export function SectionHeader({ title, hint, extra, headingRef }: Props) {
  return (
    <div
      data-section-title=""
      className="flex items-end justify-between mb-6 md:mb-5 gap-4 flex-wrap"
    >
      <div>
        <h2
          ref={headingRef}
          tabIndex={headingRef === undefined ? undefined : -1}
          className="text-[22px] font-body text-ink-deep outline-none"
        >
          {title}
        </h2>
        {hint && <p className="text-[12.5px] text-charcoal-3 mt-1.5">{hint}</p>}
      </div>
      {extra}
    </div>
  );
}
