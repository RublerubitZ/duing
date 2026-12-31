import type { ReactNode } from 'react';

import { cn } from '@/app/_lib/cn';
import { FOCUS_SCROLL_MARGIN_CLASS } from '@/components/progress/ProgressRail';
import { registrationSectionHeadingId } from '../_lib/registrationForm';
import { REGISTRATION_SECTION_IDS, REGISTRATION_SECTION_TITLES } from '../_lib/registrationProgress';
import type { ClubRegistrationFormValues } from '@duing/schemas';
import type { RegistrationPatch } from '../_lib/registrationForm';
import type { RegistrationSectionId } from '../_lib/registrationProgress';

/** 섹션 공통 props — 폼 값과, 보일 때만(blur·제출 시도 뒤) 돌려주는 오류. */
export type RegistrationSectionProps = {
  values: ClubRegistrationFormValues;
  errorOf: (fieldKey: string) => string | undefined;
  onChange: (patch: RegistrationPatch) => void;
  /** 칸을 건드림으로 적는다 — 붙여넣기처럼 한꺼번에 생긴 칸은 배열로 한 번에 넘긴다(상태 갱신 한 번). */
  onTouch: (fieldKeys: string | readonly string[]) => void;
};

type Props = { sectionId: RegistrationSectionId; description?: ReactNode; children: ReactNode };

export function RegistrationSection({ sectionId, description, children }: Props) {
  const headingId = registrationSectionHeadingId(sectionId);
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-5 rounded-lg bg-paper p-5 forced-colors:border md:p-7">
      <div className="flex flex-col gap-1">
        {/* 제출 시도·레일 이동이 포커스를 보내는 자리 — tabIndex -1 이라 평소 탭 순서에는 없다. */}
        <h2
          id={headingId}
          tabIndex={-1}
          className={cn(
            'rounded-sm text-lg font-bold text-ink-deep outline-none focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink',
            FOCUS_SCROLL_MARGIN_CLASS,
          )}
        >
          <span aria-hidden="true" className="mr-2 tabular-nums text-sage-deep">
            {REGISTRATION_SECTION_IDS.indexOf(sectionId) + 1}
          </span>
          {REGISTRATION_SECTION_TITLES[sectionId]}
        </h2>
        {description}
      </div>
      {children}
    </section>
  );
}
