import type { AssemblyQuorum } from '@duing/types';

import { formatAssemblyDateTime, formatCount, quorumProgress, type QuorumProgress } from '../_lib/assemblyView';
import { StaleNotice } from './QueryErrorNotice';

export type AssemblyPhase = 'BEFORE_OPENING' | 'OPENED' | 'CLOSED';

const PHASE_MESSAGES = { OPENED: '총회가 열렸어요.', CLOSED: '총회를 마쳤어요.' } as const;

function statusMessage(
  { current, target, remaining }: QuorumProgress,
  phase: AssemblyPhase,
  isReachedAnnounced: boolean,
): string {
  if (phase !== 'BEFORE_OPENING') return PHASE_MESSAGES[phase];
  // 충족을 공지한 뒤에는 인원이 잠시 줄어도 '더 모이면'으로 되돌리지 않는다 — 진행 단계와 말이 달라진다.
  if (isReachedAnnounced || remaining === 0) return '정족수를 채웠어요. 개회를 기다리고 있어요.';
  if (current === 0) return `${formatCount(target)}명이 모이면 총회가 열려요. 아직 세기 전이에요.`;
  return `${formatCount(remaining)}명 더 모이면 정족수를 채워요.`;
}

/** 진초록 띠 위의 정족수 — 이 화면에서 가장 큰 글자는 지금 모인 사람 수다. */
export function QuorumStatus({
  quorum,
  phase,
  reachedTime,
  openedTime,
  isStale,
}: {
  quorum: AssemblyQuorum;
  phase: AssemblyPhase;
  /** 정족수를 채운 시각·개회를 선언한 시각(`20:05`) — 관리자가 공지하기 전에는 null. */
  reachedTime: string | null;
  openedTime: string | null;
  isStale: boolean;
}) {
  const progress = quorumProgress(quorum);
  const times = [
    reachedTime && `정족수 충족 ${reachedTime}`,
    openedTime && `개회 선언 ${openedTime}`,
  ].filter(Boolean);
  return (
    <section aria-labelledby="assembly-quorum" className="min-w-0">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="assembly-quorum" className="text-[17px] !text-cream">
          지금 모인 우리
        </h2>
        {progress && (
          <span className="text-[17px] font-bold tabular-nums text-cream">{formatCount(progress.percent)}%</span>
        )}
      </div>

      {progress ? (
        <>
          <p className="mt-2 tabular-nums text-sage-soft">
            <strong className="proportional-nums text-[56px] font-extrabold leading-none tracking-tightest text-cream md:text-[80px]">
              {formatCount(progress.current)}
            </strong>
            <span className="ml-2 text-[16px] md:text-[18px]">/ {formatCount(progress.target)}명</span>
          </p>
          <div
            role="progressbar"
            aria-label="개회 정족수 달성률"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.barPercent}
            aria-valuetext={`목표 ${formatCount(progress.target)}명 중 ${formatCount(progress.current)}명, ${formatCount(progress.percent)}%`}
            className="mt-4 h-3.5 overflow-hidden rounded-full bg-cream/20 forced-colors:border"
          >
            <div
              className="h-full rounded-full bg-cream motion-safe:transition-[width] forced-colors:bg-[Highlight]"
              style={{ width: `${progress.barPercent}%` }}
            />
          </div>
          <p className="mt-4 break-keep text-[17px] font-bold text-cream md:text-[20px]">
            {statusMessage(progress, phase, reachedTime !== null)}
          </p>
        </>
      ) : (
        <p className="mt-2 text-[17px] font-semibold text-sage-soft">
          정족수 공지 예정
          {quorum.current > 0 && ` · 지금 ${formatCount(quorum.current)}명`}
        </p>
      )}

      {times.length > 0 && (
        <p className="mt-2 text-[15px] font-semibold tabular-nums text-cream md:text-[17px]">
          {times.join(' · ')}
        </p>
      )}
      {quorum.updatedAt && quorum.current > 0 && (
        <p className="mt-1.5 text-[12.5px] tabular-nums text-sage-soft">
          {formatAssemblyDateTime(quorum.updatedAt)} 업데이트
        </p>
      )}
      {isStale && <StaleNotice className="text-cream" />}
    </section>
  );
}
