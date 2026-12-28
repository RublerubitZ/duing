import { cn } from '@/app/_lib/cn';
import { AGENDA_VOTE_STATUS_LABELS, hasVoteCounts, type AgendaVote } from '../_lib/agendaVote';
import { formatCount } from '../_lib/assemblyView';

/** 안건 아래 표결 결과 — 표수는 관리자가 적은 값 그대로다. */
export function AgendaVoteResult({ vote }: { vote: AgendaVote }) {
  const counts = [
    { label: '찬성', count: vote.approve },
    { label: '반대', count: vote.against },
    { label: '기권', count: vote.abstain },
  ];
  return (
    <div className="mt-3">
      <p
        className={cn(
          'inline-flex rounded-full px-3 py-1 text-[13px] font-bold',
          vote.status === 'PASSED' ? 'bg-ink text-paper' : 'bg-graysoft text-charcoal',
        )}
      >
        {vote.status === 'VOTING' ? '표결 진행 중' : AGENDA_VOTE_STATUS_LABELS[vote.status]}
      </p>
      {vote.status === 'VOTING' && (
        <p className="mt-2 break-keep text-[14px] text-charcoal-2">
          표결이 끝나면 결과를 알려 드려요.
        </p>
      )}
      {hasVoteCounts(vote) && (
        <dl className="mt-3 grid max-w-md grid-cols-3 gap-2">
          {counts.map(({ label, count }) => (
            <div key={label} className="min-w-0">
              <dt className="text-[13px] text-charcoal-2">{label}</dt>
              <dd className="text-[20px] font-bold tabular-nums text-ink-deep [overflow-wrap:anywhere] md:text-[24px]">
                {formatCount(count)}표
              </dd>
            </div>
          ))}
        </dl>
      )}
    </div>
  );
}
