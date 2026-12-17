'use client';

import { useEffect, useRef } from 'react';

import { Check } from '@/components/duing/Icon';

type Props = { clubName: string; onViewStatus: () => void };

export function RegistrationSubmitted({ clubName, onViewStatus }: Props) {
  const headingRef = useRef<HTMLHeadingElement>(null);

  // 신청서가 통째로 바뀌므로 포커스를 새 제목으로 옮겨 화면이 바뀐 것을 알린다.
  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <section
      aria-labelledby="club-registration-submitted-heading"
      className="mx-auto flex max-w-xl flex-col items-center gap-4 rounded-lg bg-paper px-6 py-12 text-center forced-colors:border"
    >
      <span aria-hidden="true" className="grid size-14 place-items-center rounded-full bg-sage/10 text-sage-deep">
        <Check size={28} strokeWidth={2.5} />
      </span>
      <h2
        id="club-registration-submitted-heading"
        ref={headingRef}
        tabIndex={-1}
        className="text-xl font-bold text-ink-deep outline-none"
      >
        등록 신청을 보냈어요
      </h2>
      <p className="break-keep text-sm text-charcoal-2">
        <strong className="font-semibold text-ink">{clubName}</strong> 등록 신청이 접수됐어요. 총동연이 심사한 뒤
        알림으로 결과를 알려 드려요.
      </p>
      <button type="button" onClick={onViewStatus} className="btn btn-primary min-h-11">
        신청 현황 보기
      </button>
    </section>
  );
}
