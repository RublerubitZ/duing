'use client';

import { useState } from 'react';

import type { AssemblyInfo } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { Skeleton } from '@/components/loading/Skeleton';
import { PLAIN_TEXT_CLASS } from '../_lib/assemblyUi';
import { formatAssemblyDateTime, TO_BE_ANNOUNCED } from '../_lib/assemblyView';

// 모바일에서 두 줄을 넘길 만한 메시지만 접는다 — 390px 첫 화면에 정족수가 남아야 한다.
const COLLAPSE_MESSAGE_LENGTH = 50;

type Props = { info: AssemblyInfo | undefined; isLoading: boolean };

export function AssemblyHero({ info, isLoading }: Props) {
  const [expanded, setExpanded] = useState(false);
  const message = info?.message ?? null;
  const collapsible =
    message !== null && (message.length > COLLAPSE_MESSAGE_LENGTH || message.includes('\n'));

  return (
    <header className="pb-5 pt-3 md:pb-9 md:pt-8">
      <h1 className="text-[28px] md:text-[48px]">대구대학교 학생총회</h1>
      {info?.slogan && (
        <p className={cn('mt-2.5 text-[17px] font-semibold leading-snug text-ink md:mt-4 md:text-[24px]', PLAIN_TEXT_CLASS)}>
          {info.slogan}
        </p>
      )}
      {message !== null && (
        <div className="mt-1.5 max-w-2xl md:mt-3">
          <p
            className={cn(
              'text-[14px] text-charcoal-2 md:text-[16px]',
              PLAIN_TEXT_CLASS,
              collapsible && !expanded && 'max-md:line-clamp-2',
            )}
          >
            {message}
          </p>
          {collapsible && (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => setExpanded((previous) => !previous)}
              className="-ml-2 inline-flex min-h-11 items-center px-2 text-[13px] font-semibold text-ink underline underline-offset-2 md:hidden"
            >
              {expanded ? '접기' : '더 보기'}
            </button>
          )}
        </div>
      )}
      {isLoading && (
        <div role="status" aria-label="총회 정보 불러오는 중" className="mt-3 animate-pulse space-y-2 motion-reduce:animate-none">
          <Skeleton className="h-5 w-56" />
          <Skeleton className="h-5 w-40" />
        </div>
      )}
      {info && (
        <dl className="mt-3 grid gap-1 text-[15px] md:mt-5 md:text-[17px]">
          <HeroFact label="일시" value={info.startsAt && formatAssemblyDateTime(info.startsAt)} />
          <HeroFact label="장소" value={info.place} />
        </dl>
      )}
    </header>
  );
}

function HeroFact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex gap-3">
      <dt className="shrink-0 text-charcoal-3">{label}</dt>
      <dd className="min-w-0 font-semibold tabular-nums text-ink-deep [overflow-wrap:anywhere]">
        {value ?? TO_BE_ANNOUNCED}
      </dd>
    </div>
  );
}
