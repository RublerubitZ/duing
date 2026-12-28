/** 표결 전은 null 로 둔다. 가결 여부는 의사정족수·회칙에 따라 달라 계산하지 않고 관리자가 고른다. */
export type AgendaVoteStatus = 'VOTING' | 'PASSED' | 'REJECTED';

export type AgendaVote = {
  status: AgendaVoteStatus;
  approve: number;
  against: number;
  abstain: number;
};

export const AGENDA_VOTE_STATUS_LABELS: Record<AgendaVoteStatus, string> = {
  VOTING: '표결 중',
  PASSED: '가결',
  REJECTED: '부결',
};

/** 표수를 보여도 되는지 — 표결 중이거나 표수를 세지 않은(모두 0) 의결은 0표가 결과로 읽히지 않게 상태만 보인다. */
export const hasVoteCounts = ({ status, approve, against, abstain }: AgendaVote) =>
  status !== 'VOTING' && approve + against + abstain > 0;

const VOTE_SUFFIX = /\s*\[찬성 (\d+) · 반대 (\d+) · 기권 (\d+) · (표결 중|가결|부결)\]$/;

const STATUS_BY_LABEL = Object.fromEntries(
  Object.entries(AGENDA_VOTE_STATUS_LABELS).map(([status, label]) => [label, status]),
) as Record<string, AgendaVoteStatus>;

// shortcut: 표결 결과를 안건 글 끝에 `[찬성 1 · 반대 0 · 기권 0 · 가결]` 로 적어 보관한다(총회 중 서버 재기동을 피하려고).
// 표결 종류가 늘거나 집계가 필요해지면 서버에 칸을 따로 만든다.
export function parseAgendaItem(text: string): { title: string; vote: AgendaVote | null } {
  const match = VOTE_SUFFIX.exec(text);
  const status = STATUS_BY_LABEL[match?.[4] ?? ''];
  if (!match || !status) return { title: text, vote: null };
  return {
    title: text.slice(0, match.index),
    vote: {
      status,
      approve: Number(match[1]),
      against: Number(match[2]),
      abstain: Number(match[3]),
    },
  };
}

export function formatAgendaItem(title: string, vote: AgendaVote | null): string {
  if (!vote) return title;
  return `${title} [찬성 ${vote.approve} · 반대 ${vote.against} · 기권 ${vote.abstain} · ${AGENDA_VOTE_STATUS_LABELS[vote.status]}]`;
}
