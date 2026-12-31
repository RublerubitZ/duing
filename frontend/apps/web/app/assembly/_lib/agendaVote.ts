/** 상정 전은 null 로 둔다. 가결 여부는 의사정족수·회칙에 따라 달라 계산하지 않고 관리자가 고른다. */
export type AgendaVoteStatus = 'DISCUSSING' | 'VOTING' | 'COUNTING' | 'PASSED' | 'REJECTED';

export type AgendaVote = {
  status: AgendaVoteStatus;
  approve: number;
  against: number;
  abstain: number;
  invalid: number;
  /** 관리자가 적은 총 투표수 — 적지 않았으면 null 이고 표의 합을 쓴다. */
  total: number | null;
  /** 의결한 시각(`20:50`) — 적지 않았거나 표결 중이면 null. */
  decidedAt: string | null;
};

export const AGENDA_VOTE_STATUS_LABELS: Record<AgendaVoteStatus, string> = {
  DISCUSSING: '상정·발언 중',
  VOTING: '표결 중',
  COUNTING: '개표 중',
  PASSED: '가결',
  REJECTED: '부결',
};

/** 표결이 끝나 결과가 있는지. */
export const isDecidedStatus = (status: AgendaVoteStatus | '') =>
  status === 'PASSED' || status === 'REJECTED';

/** 표수를 보여도 되는지 — 의결 전이거나 표수를 세지 않은(모두 0) 의결은 0표가 결과로 읽히지 않게 상태만 보인다. */
export const hasVoteCounts = (vote: AgendaVote) => isDecidedStatus(vote.status) && sumVotes(vote) > 0;

/** 표 종류와 이름 — 화면·결과 이미지·관리자 입력이 같은 순서를 쓴다. */
export const VOTE_COUNT_FIELDS = [
  { key: 'approve', label: '찬성' },
  { key: 'against', label: '반대' },
  { key: 'abstain', label: '기권' },
  { key: 'invalid', label: '무효' },
] as const;

/** 기권·무효까지 더한 표의 합. */
export const sumVotes = ({
  approve,
  against,
  abstain,
  invalid,
}: Pick<AgendaVote, 'approve' | 'against' | 'abstain' | 'invalid'>) =>
  approve + against + abstain + invalid;

/** 총 투표수 — 비율의 분모다. */
export const totalVotes = (vote: AgendaVote) => vote.total ?? sumVotes(vote);

/** 가장 많은 표의 비율(`90.1% 찬성`) — 1위가 둘 이상이거나 표가 없으면 null. */
export function leadingShareText(vote: AgendaVote): string | null {
  const total = totalVotes(vote);
  const highest = Math.max(...VOTE_COUNT_FIELDS.map(({ key }) => vote[key]));
  const [leader, tied] = VOTE_COUNT_FIELDS.filter(({ key }) => vote[key] === highest);
  if (total === 0 || !leader || tied) return null;
  // 곱하고 나서 나눈다 — 먼저 나누면 50.25% 가 50.2% 로 내려간다.
  const percent = Math.round((highest * 1000) / total) / 10;
  // 한 표라도 갈렸으면 반올림해도 100% 로 적지 않는다.
  return `${highest === total ? 100 : Math.min(percent, 99.9)}% ${leader.label}`;
}

// 총 투표수·무효·시각은 대괄호 앞에 이 순서로 둔다 — 이 칸을 모르는 옛 화면이 열려 있어도 표결 결과는 그대로 읽힌다.
const VOTE_SUFFIX =
  /\s*(?:\(총 (\d+)\) )?(?:\(무효 (\d+)\) )?(?:\((\d{2}:\d{2}) 의결\) )?\[찬성 (\d+) · 반대 (\d+) · 기권 (\d+) · (표결 중|가결|부결)\]$/;

const DISCUSSING_SUFFIX = ` [${AGENDA_VOTE_STATUS_LABELS.DISCUSSING}]`;

// '표결 중' 앞에 덧붙인다 — 개표를 모르는 옛 화면이 열려 있어도 표결 중으로 읽혀 진행 단계가 뒤로 가지 않는다.
const COUNTING_MARK = ` (${AGENDA_VOTE_STATUS_LABELS.COUNTING})`;

const withoutStatusMarks = (text: string) =>
  [COUNTING_MARK, DISCUSSING_SUFFIX].reduce(
    (title, mark) => (title.endsWith(mark) ? title.slice(0, -mark.length) : title),
    text,
  );

const STATUS_BY_LABEL = Object.fromEntries(
  Object.entries(AGENDA_VOTE_STATUS_LABELS).map(([status, label]) => [label, status]),
) as Record<string, AgendaVoteStatus>;

// shortcut: 표결 결과를 안건 글 끝에 `(총 2) (무효 1) (20:50 의결) [찬성 1 · 반대 0 · 기권 0 · 가결]` 로 적어 보관한다(총회 중 서버 재기동을 피하려고).
// 표결 종류가 늘거나 집계가 필요해지면 서버에 칸을 따로 만든다.
export function parseAgendaItem(text: string): { title: string; vote: AgendaVote | null } {
  if (text.endsWith(DISCUSSING_SUFFIX)) {
    return {
      title: withoutStatusMarks(text),
      vote: { status: 'DISCUSSING', approve: 0, against: 0, abstain: 0, invalid: 0, total: null, decidedAt: null },
    };
  }
  const match = VOTE_SUFFIX.exec(text);
  const status = STATUS_BY_LABEL[match?.[7] ?? ''];
  if (!match || !status) return { title: text, vote: null };
  const markedTitle = text.slice(0, match.index);
  return {
    // 이 상태를 모르는 옛 관리자 화면에서 다음으로 넘기면 발언 중·개표 중 표시가 제목에 남는다.
    title: withoutStatusMarks(markedTitle),
    vote: {
      status: status === 'VOTING' && markedTitle.endsWith(COUNTING_MARK) ? 'COUNTING' : status,
      approve: Number(match[4]),
      against: Number(match[5]),
      abstain: Number(match[6]),
      invalid: Number(match[2] ?? 0),
      total: match[1] === undefined ? null : Number(match[1]),
      decidedAt: match[3] ?? null,
    },
  };
}

export function formatAgendaItem(title: string, vote: AgendaVote | null): string {
  if (!vote) return title;
  if (vote.status === 'DISCUSSING') return `${title}${DISCUSSING_SUFFIX}`;
  if (vote.status === 'COUNTING') {
    return formatAgendaItem(`${title}${COUNTING_MARK}`, { ...vote, status: 'VOTING' });
  }
  const total = vote.total === null ? '' : ` (총 ${vote.total})`;
  const invalid = vote.invalid > 0 ? ` (무효 ${vote.invalid})` : '';
  const decidedAt = vote.decidedAt ? ` (${vote.decidedAt} 의결)` : '';
  return `${title}${total}${invalid}${decidedAt} [찬성 ${vote.approve} · 반대 ${vote.against} · 기권 ${vote.abstain} · ${AGENDA_VOTE_STATUS_LABELS[vote.status]}]`;
}
