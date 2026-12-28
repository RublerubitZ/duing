import { AGENDA_VOTE_STATUS_LABELS } from '@/app/assembly/_lib/agendaVote';
import type { AgendaLine } from '../_lib/assemblyForms';
import { INPUT_CLASS } from './assemblyUi';

const COUNT_FIELDS = [
  { key: 'approve', label: '찬성' },
  { key: 'against', label: '반대' },
  { key: 'abstain', label: '기권' },
] as const;

/** 안건 한 건의 표결 상태와 표수 — 표수 칸은 가결·부결을 고른 뒤에 나온다. */
export function AgendaVoteFields({
  line,
  agendaNumber,
  onChange,
}: {
  line: AgendaLine;
  agendaNumber: number;
  onChange: (changes: Partial<AgendaLine>) => void;
}) {
  return (
    <div className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-4">
      <select
        aria-label={`안건 ${agendaNumber} 표결 상태`}
        value={line.voteStatus}
        onChange={(event) =>
          onChange({ voteStatus: event.target.value as AgendaLine['voteStatus'] })
        }
        className={`${INPUT_CLASS} col-span-3 sm:col-span-1`}
      >
        <option value="">표결 전</option>
        {Object.entries(AGENDA_VOTE_STATUS_LABELS).map(([status, label]) => (
          <option key={status} value={status}>
            {label}
          </option>
        ))}
      </select>
      {(line.voteStatus === 'PASSED' || line.voteStatus === 'REJECTED') &&
        COUNT_FIELDS.map(({ key, label }) => (
          <label key={key} className="flex min-w-0 items-center gap-2 text-[13px] text-charcoal-2">
            <span className="shrink-0">{label}</span>
            <input
              aria-label={`안건 ${agendaNumber} ${label} 표수`}
              inputMode="numeric"
              autoComplete="off"
              maxLength={6}
              value={line[key]}
              onFocus={(event) => event.target.select()}
              onChange={(event) => onChange({ [key]: event.target.value })}
              className={INPUT_CLASS}
            />
          </label>
        ))}
    </div>
  );
}
