/** 상정 전은 null 로 둔다. 가결 여부는 의사정족수·회칙에 따라 달라 계산하지 않고 관리자가 고른다. */
export type AgendaVoteStatus = 'DISCUSSING' | 'VOTING' | 'PASSED' | 'REJECTED';

export type AgendaVote = {
  status: AgendaVoteStatus;
  approve: number;
  against: number;
  abstain: number;
  invalid: number;
  /** 의결한 시각(`20:50`) — 적지 않았거나 표결 중이면 null. */
  decidedAt: string | null;
};

export const AGENDA_VOTE_STATUS_LABELS: Record<AgendaVoteStatus, string> = {
  DISCUSSING: '상정·발언 중',
  VOTING: '표결 중',
  PASSED: '가결',
  REJECTED: '부결',
};

/** 표결이 끝나 결과가 있는지. */
export const isDecidedStatus = (status: AgendaVoteStatus | '') =>
  status === 'PASSED' || status === 'REJECTED';

/** 표수를 보여도 되는지 — 의결 전이거나 표수를 세지 않은(모두 0) 의결은 0표가 결과로 읽히지 않게 상태만 보인다. */
export const hasVoteCounts = (vote: AgendaVote) => isDecidedStatus(vote.status) && totalVotes(vote) > 0;

/** 표 종류와 이름 — 화면·결과 이미지·관리자 입력이 같은 순서를 쓴다. */
export const VOTE_COUNT_FIELDS = [
  { key: 'approve', label: '찬성' },
  { key: 'against', label: '반대' },
  { key: 'abstain', label: '기권' },
  { key: 'invalid', label: '무효' },
] as const;

/** 기권·무효까지 더한 전체 투표수 — 비율의 분모다. */
export const totalVotes = ({
  approve,
  against,
  abstain,
  invalid,
}: Pick<AgendaVote, 'approve' | 'against' | 'abstain' | 'invalid'>) =>
  approve + against + abstain + invalid;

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

// 무효·시각은 대괄호 앞에 이 순서로 둔다 — 이 칸을 모르는 옛 화면이 열려 있어도 표결 결과는 그대로 읽힌다.
const VOTE_SUFFIX =
  /\s*(?:\(무효 (\d+)\) )?(?:\((\d{2}:\d{2}) 의결\) )?\[찬성 (\d+) · 반대 (\d+) · 기권 (\d+) · (표결 중|가결|부결)\]$/;

const DISCUSSING_SUFFIX = ` [${AGENDA_VOTE_STATUS_LABELS.DISCUSSING}]`;

const withoutDiscussingSuffix = (text: string) =>
  text.endsWith(DISCUSSING_SUFFIX) ? text.slice(0, -DISCUSSING_SUFFIX.length) : text;

const STATUS_BY_LABEL = Object.fromEntries(
  Object.entries(AGENDA_VOTE_STATUS_LABELS).map(([status, label]) => [label, status]),
) as Record<string, AgendaVoteStatus>;

// shortcut: 표결 결과를 안건 글 끝에 `(무효 1) (20:50 의결) [찬성 1 · 반대 0 · 기권 0 · 가결]` 로 적어 보관한다(총회 중 서버 재기동을 피하려고).
// 표결 종류가 늘거나 집계가 필요해지면 서버에 칸을 따로 만든다.
export function parseAgendaItem(text: string): { title: string; vote: AgendaVote | null } {
  if (text.endsWith(DISCUSSING_SUFFIX)) {
    return {
      title: withoutDiscussingSuffix(text),
      vote: { status: 'DISCUSSING', approve: 0, against: 0, abstain: 0, invalid: 0, decidedAt: null },
    };
  }
  const match = VOTE_SUFFIX.exec(text);
  const status = STATUS_BY_LABEL[match?.[6] ?? ''];
  if (!match || !status) return { title: text, vote: null };
  return {
    // 이 상태를 모르는 옛 관리자 화면에서 표결로 넘기면 발언 중 표시가 제목에 남는다.
    title: withoutDiscussingSuffix(text.slice(0, match.index)),
    vote: {
      status,
      approve: Number(match[3]),
      against: Number(match[4]),
      abstain: Number(match[5]),
      invalid: Number(match[1] ?? 0),
      decidedAt: match[2] ?? null,
    },
  };
}

export function formatAgendaItem(title: string, vote: AgendaVote | null): string {
  if (!vote) return title;
  if (vote.status === 'DISCUSSING') return `${title}${DISCUSSING_SUFFIX}`;
  const invalid = vote.invalid > 0 ? ` (무효 ${vote.invalid})` : '';
  const decidedAt = vote.decidedAt ? ` (${vote.decidedAt} 의결)` : '';
  return `${title}${invalid}${decidedAt} [찬성 ${vote.approve} · 반대 ${vote.against} · 기권 ${vote.abstain} · ${AGENDA_VOTE_STATUS_LABELS[vote.status]}]`;
}
