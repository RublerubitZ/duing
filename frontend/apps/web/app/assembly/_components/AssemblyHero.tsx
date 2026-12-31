'use client';

import { useState } from 'react';

import type { AssemblyInfo, AssemblyQuorum } from '@duing/types';

import { cn } from '@/app/_lib/cn';
import { Skeleton } from '@/components/loading/Skeleton';
import { PLAIN_TEXT_CLASS } from '../_lib/assemblyUi';
import { formatAssemblyDateTime, TO_BE_ANNOUNCED } from '../_lib/assemblyView';
import { QuorumStatus, type AssemblyPhase } from './QuorumStatus';

// 모바일에서 두 줄을 넘길 만한 메시지만 접는다 — 390px 첫 화면에 정족수가 남아야 한다.
const COLLAPSE_MESSAGE_LENGTH = 70;

/** 관리자가 슬로건을 비워 둔 동안의 문구 — 정족수가 차야 총회가 열린다는 사실만 말한다. */
const DEFAULT_SLOGAN = '모이면, 시작됩니다.';

type Props = {
  info: AssemblyInfo | undefined;
  quorum: AssemblyQuorum | undefined;
  /** 유튜브 생중계 주소 — 없으면 버튼을 그리지 않는다. */
  liveHref: string | null;
  phase: AssemblyPhase;
  /** 정족수를 채운 시각·개회를 선언한 시각 — 공지 전에는 null. */
  reachedTime: string | null;
  openedTime: string | null;
  isLoading: boolean;
  isStale: boolean;
};

/** 페이지에 한 번뿐인 진초록 띠 — 이름·슬로건·일시와 정족수를 한 면에 모은다. */
export function AssemblyHero({
  info,
  quorum,
  liveHref,
  phase,
  reachedTime,
  openedTime,
  isLoading,
  isStale,
}: Props) {
  const [expanded, setExpanded] = useState(false);
  const message = info?.message ?? null;
  const collapsible =
    message !== null && (message.length > COLLAPSE_MESSAGE_LENGTH || message.includes('\n'));

  return (
    <div className="bg-ink-deep text-cream">
      <div className="mx-auto grid max-w-layout gap-8 px-4 pb-9 pt-8 sm:px-6 md:grid-cols-[1.15fr_1fr] md:items-end md:gap-16 md:px-10 md:pb-16 md:pt-16">
        <header className="min-w-0">
          <h1 className="type-display text-[34px] !text-cream sm:text-[44px] md:text-[52px] lg:text-[64px]">
            대구대학교{' '}
            <br />
            학생총회
          </h1>
          <p
            className={cn(
              'mt-2 text-[19px] font-bold leading-snug text-cream md:mt-4 md:text-[26px]',
              PLAIN_TEXT_CLASS,
            )}
          >
            {/* 받기 전에는 자리만 둔다 — 관리자가 적은 슬로건으로 문구가 바뀌어 보이지 않게 한다. */}
            {info ? (info.slogan ?? DEFAULT_SLOGAN) : '\u00a0'}
          </p>
          {message !== null && (
            <div className="mt-2 max-w-2xl md:mt-3">
              <p
                className={cn(
                  'text-[14px] text-sage-soft md:text-[16px]',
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
                  className="-ml-2 inline-flex min-h-11 items-center px-2 text-[13px] font-semibold text-cream underline underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-cream md:hidden"
                >
                  {expanded ? '접기' : '더 보기'}
                </button>
              )}
            </div>
          )}
          {info && (
            <dl className="mt-4 grid gap-1 text-[16px] md:mt-6 md:text-[18px]">
              <HeroFact label="일시" value={info.startsAt && formatAssemblyDateTime(info.startsAt)} />
              <HeroFact label="장소" value={info.place} />
            </dl>
          )}
          {liveHref !== null && (
            <a
              href={liveHref}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary mt-5 min-h-12 w-full text-[16px] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-cream sm:w-auto sm:px-7"
            >
              생중계 보기
              <span className="sr-only"> (유튜브, 새 창)</span>
            </a>
          )}
        </header>
        {quorum && (
          <QuorumStatus
            quorum={quorum}
            phase={phase}
            reachedTime={reachedTime}
            openedTime={openedTime}
            isStale={isStale}
          />
        )}
        {isLoading && (
          <div
            role="status"
            aria-label="총회 정보 불러오는 중"
            className="animate-pulse space-y-3 motion-reduce:animate-none"
          >
            <Skeleton className="h-6 w-40 bg-cream/15" />
            <Skeleton className="h-14 w-56 bg-cream/15" />
            <Skeleton className="h-3 w-full bg-cream/15" />
          </div>
        )}
      </div>
    </div>
  );
}

function HeroFact({ label, value }: { label: string; value: string | null }) {
  return (
    <div className="flex gap-3">
      <dt className="shrink-0 text-sage-soft">{label}</dt>
      <dd className="min-w-0 font-bold tabular-nums text-cream [overflow-wrap:anywhere]">
        {value ?? TO_BE_ANNOUNCED}
      </dd>
    </div>
  );
}
