import { AGENDA_VOTE_STATUS_LABELS, isDecidedStatus, VOTE_COUNT_FIELDS } from '@/app/assembly/_lib/agendaVote';
import { formatCount, toKstInputValue } from '@/app/assembly/_lib/assemblyView';
import { parseCount, type AgendaLine } from '../_lib/assemblyForms';
import { FormMessage, INPUT_CLASS } from './assemblyUi';

/** 안건 한 건의 표결 상태·표수·의결 시각 — 표수와 시각 칸은 가결·부결을 고른 뒤에 나온다. */
export function AgendaVoteFields({
  line,
  agendaNumber,
  onChange,
}: {
  line: AgendaLine;
  agendaNumber: number;
  onChange: (changes: Partial<AgendaLine>) => void;
}) {
  const changeStatus = (voteStatus: AgendaLine['voteStatus']) => {
    // 결과를 처음 고른 때를 의결 시각으로 채운다 — 가결·부결을 바로잡을 때는 적어 둔 시각을 지킨다.
    const now = toKstInputValue(new Date()).slice(11, 16);
    const decidedAt = isDecidedStatus(line.voteStatus) ? line.decidedAt : now;
    onChange({ voteStatus, decidedAt: isDecidedStatus(voteStatus) ? decidedAt : '' });
  };

  const voteTotal = VOTE_COUNT_FIELDS.reduce(
    (total, { key }) => total + (parseCount(line[key]) ?? 0),
    0,
  );
  const enteredTotal = parseCount(line.total);
  const isTotalMismatched = enteredTotal !== null && enteredTotal !== voteTotal;

  return (
    <div className="mt-2 grid grid-cols-2 gap-2 md:grid-cols-4">
      <select
        aria-label={`안건 ${agendaNumber} 표결 상태`}
        value={line.voteStatus}
        onChange={(event) => changeStatus(event.target.value as AgendaLine['voteStatus'])}
        className={`${INPUT_CLASS} col-span-2 md:col-span-4`}
      >
        <option value="">상정 전</option>
        {Object.entries(AGENDA_VOTE_STATUS_LABELS).map(([status, label]) => (
          <option key={status} value={status}>
            {label}
          </option>
        ))}
      </select>
      {isDecidedStatus(line.voteStatus) &&
        VOTE_COUNT_FIELDS.map(({ key, label }) => (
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
      {isDecidedStatus(line.voteStatus) && (
        <label className="col-span-2 flex min-w-0 items-center gap-2 text-[13px] text-charcoal-2">
          <span className="shrink-0">총 투표수</span>
          <input
            aria-label={`안건 ${agendaNumber} 총 투표수`}
            inputMode="numeric"
            autoComplete="off"
            maxLength={6}
            value={line.total}
            onFocus={(event) => event.target.select()}
            onChange={(event) => onChange({ total: event.target.value })}
            className={INPUT_CLASS}
          />
        </label>
      )}
      {isDecidedStatus(line.voteStatus) && (
        <label className="col-span-2 flex min-w-0 items-center gap-2 text-[13px] text-charcoal-2">
          <span className="shrink-0">의결 시각</span>
          <input
            type="time"
            aria-label={`안건 ${agendaNumber} 의결 시각`}
            value={line.decidedAt}
            onChange={(event) => onChange({ decidedAt: event.target.value })}
            className={INPUT_CLASS}
          />
        </label>
      )}
      {isDecidedStatus(line.voteStatus) && (
        <p className="col-span-full break-keep text-[13px] tabular-nums text-charcoal-2">
          표의 합 {formatCount(voteTotal)}표 · 총 투표수를 비워 두면 표의 합으로 계산해요.
        </p>
      )}
      {isDecidedStatus(line.voteStatus) && isTotalMismatched && (
        <div className="col-span-full">
          <FormMessage tone="notice">
            {`안건 ${agendaNumber}의 표의 합이 총 투표수와 달라요. 저장하기 전에 확인해주세요.`}
          </FormMessage>
        </div>
      )}
    </div>
  );
}
