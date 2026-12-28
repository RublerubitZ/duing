import { cn } from '@/app/_lib/cn';
import {
  AGENDA_VOTE_STATUS_LABELS,
  hasVoteCounts,
  leadingShareText,
  sumVotes,
  totalVotes,
  VOTE_COUNT_FIELDS,
  type AgendaVote,
  type AgendaVoteStatus,
} from '../_lib/agendaVote';
import { formatCount } from '../_lib/assemblyView';

/** 비율 막대와 이름 옆 표시의 색 — 표수를 글로도 적어 색만으로 구분하지 않는다. */
const VOTE_COLORS = {
  approve: 'bg-ink',
  against: 'bg-warm',
  abstain: 'bg-field',
  invalid: 'border border-field bg-line',
} as const;

const IN_PROGRESS_LABELS: Partial<Record<AgendaVoteStatus, string>> = {
  VOTING: '표결 진행 중',
  COUNTING: '개표 진행 중',
};

/** 안건 아래 표결 결과 — 표수는 관리자가 적은 값 그대로고, 비율은 전체 투표수로 나눈다. */
export function AgendaVoteResult({ vote }: { vote: AgendaVote }) {
  const leadingShare = leadingShareText(vote);
  const uncounted = totalVotes(vote) - sumVotes(vote);
  return (
    <div className="mt-3">
      <p
        className={cn(
          'inline-flex rounded-full px-3 py-1 text-[13px] font-bold',
          vote.status === 'PASSED' ? 'bg-ink text-paper' : 'bg-graysoft text-charcoal',
        )}
      >
        {IN_PROGRESS_LABELS[vote.status] ?? AGENDA_VOTE_STATUS_LABELS[vote.status]}
      </p>
      {vote.status === 'DISCUSSING' && (
        <p className="mt-2 break-keep text-[14px] text-charcoal-2">
          자유 발언 시간이에요. 표결은 아직 시작하지 않았어요.
        </p>
      )}
      {vote.status === 'VOTING' && (
        <p className="mt-2 break-keep text-[14px] text-charcoal-2">
          표결이 끝나면 결과를 알려 드려요.
        </p>
      )}
      {vote.status === 'COUNTING' && (
        <p className="mt-2 break-keep text-[14px] text-charcoal-2">
          개표가 끝나면 결과를 알려 드려요.
        </p>
      )}
      {hasVoteCounts(vote) && (
        <div className="mt-3 max-w-md">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3">
            {leadingShare && (
              <strong className="text-[24px] font-extrabold text-ink-deep md:text-[28px]">
                {leadingShare}
              </strong>
            )}
            <span className="text-[14px] tabular-nums text-charcoal-2">
              총 {formatCount(totalVotes(vote))}표
            </span>
          </p>
          <div aria-hidden className="mt-2 flex h-3 gap-0.5 overflow-hidden rounded-full forced-colors:hidden">
            {VOTE_COUNT_FIELDS.filter(({ key }) => vote[key] > 0).map(({ key }) => (
              <span
                key={key}
                className={cn('min-w-[3px] basis-0', VOTE_COLORS[key])}
                style={{ flexGrow: vote[key] }}
              />
            ))}
            {uncounted > 0 && (
              <span className="basis-0 bg-graysoft" style={{ flexGrow: uncounted }} />
            )}
          </div>
          <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 sm:grid-cols-4">
            {VOTE_COUNT_FIELDS.map(({ key, label }) => (
              <div key={key} className="min-w-0">
                <dt className="flex items-center gap-1.5 text-[13px] text-charcoal-2">
                  <span
                    aria-hidden
                    className={cn('h-2.5 w-2.5 shrink-0 rounded-full forced-colors:hidden', VOTE_COLORS[key])}
                  />
                  {label}
                </dt>
                <dd className="text-[20px] font-bold tabular-nums text-ink-deep [overflow-wrap:anywhere]">
                  {formatCount(vote[key])}표
                </dd>
              </div>
            ))}
          </dl>
        </div>
      )}
    </div>
  );
}
