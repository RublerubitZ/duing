import type { AssemblyQuorum } from '@duing/types';

import { formatAssemblyDateTime, formatCount, quorumProgress } from '../_lib/assemblyView';
import { StaleNotice } from './QueryErrorNotice';

export function QuorumCard({ quorum, isStale }: { quorum: AssemblyQuorum; isStale: boolean }) {
  const progress = quorumProgress(quorum);
  return (
    <section aria-labelledby="assembly-quorum" className="card p-5 md:p-6">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="assembly-quorum" className="text-[17px]">
          정족수 현황
        </h2>
        {progress && (
          <span className="text-[17px] font-bold tabular-nums text-ink">{formatCount(progress.percent)}%</span>
        )}
      </div>

      {progress ? (
        <>
          <p className="mt-3 tabular-nums text-charcoal-2">
            <strong className="text-[34px] font-bold leading-none tracking-tightest text-ink-deep md:text-[44px]">
              {formatCount(progress.current)}
            </strong>
            <span className="ml-1.5 text-[15px]">/ {formatCount(progress.target)}명</span>
          </p>
          <div
            role="progressbar"
            aria-label="개회 정족수 달성률"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={progress.barPercent}
            aria-valuetext={`목표 ${formatCount(progress.target)}명 중 ${formatCount(progress.current)}명, ${formatCount(progress.percent)}%`}
            className="mt-3 h-3 overflow-hidden rounded-full bg-sage-mist forced-colors:border"
          >
            <div
              className="h-full rounded-full bg-ink motion-safe:transition-[width] forced-colors:bg-[Highlight]"
              style={{ width: `${progress.barPercent}%` }}
            />
          </div>
          <p className="mt-3 text-[14px] font-semibold text-ink-deep">
            {progress.remaining > 0
              ? `${formatCount(progress.remaining)}명 더 모이면 정족수를 채워요.`
              : '정족수를 채웠어요.'}
          </p>
        </>
      ) : (
        <p className="mt-3 text-[15px] text-charcoal-2">
          정족수 공지 예정
          {quorum.current > 0 && ` · 지금 ${formatCount(quorum.current)}명`}
        </p>
      )}

      {quorum.updatedAt && (
        <p className="mt-1.5 text-[12.5px] tabular-nums text-charcoal-3">
          {formatAssemblyDateTime(quorum.updatedAt)} 업데이트
        </p>
      )}
      {isStale && <StaleNotice />}
    </section>
  );
}
