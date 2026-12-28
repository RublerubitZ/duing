import type { AssemblyPost } from '@duing/types';

import { AGENDA_VOTE_STATUS_LABELS, parseAgendaItem } from './agendaVote';
import { QUORUM_REACHED_NOTICE_TITLE } from './assemblyView';

type NoticeTitle = Pick<AssemblyPost, 'title'>;

/** 관리자 '현황' 탭이 올리는 공지 제목 — 이 공지가 보이는 동안 총회를 마친 것으로 본다. */
export const CLOSED_NOTICE_TITLE = '폐회';
/** 제목이 이 말로 시작하는 공지는 공지 대신 '선언문·결의문' 구역에 보인다. */
export const FULL_TEXT_PREFIX = '[전문]';

export const isAssemblyClosed = (notices: readonly NoticeTitle[]) =>
  notices.some(({ title }) => title === CLOSED_NOTICE_TITLE);

export const isFullTextNotice = ({ title }: NoticeTitle) => title.startsWith(FULL_TEXT_PREFIX);

export const fullTextTitle = ({ title }: NoticeTitle) =>
  title.slice(FULL_TEXT_PREFIX.length).trim() || '전문';

export type AssemblyStep = {
  label: string;
  /** 표결 단계의 상태(표결 중·가결·부결). */
  detail: string | null;
  isReached: boolean;
  isCurrent: boolean;
};

/** 관리자가 이미 적은 값(정족수 충족 공지·표결 상태·폐회 공지)만으로 진행 단계를 만든다 — 따로 입력하지 않는다. */
export function assemblySteps(
  agenda: readonly string[],
  notices: readonly NoticeTitle[],
): AssemblyStep[] {
  const votes = agenda.map((agendaItem) => parseAgendaItem(agendaItem).vote);
  const isClosed = isAssemblyClosed(notices);
  const isQuorumReached =
    votes.some((vote) => vote !== null) ||
    notices.some(({ title }) => title === QUORUM_REACHED_NOTICE_TITLE);
  const steps = [
    { label: '입장', detail: null, isReached: true },
    { label: '정족수 충족', detail: null, isReached: isQuorumReached },
    ...votes.map((vote, index) => ({
      label: `${index + 1}안건`,
      detail: vote && AGENDA_VOTE_STATUS_LABELS[vote.status],
      isReached: vote !== null,
    })),
    { label: '폐회', detail: null, isReached: isClosed },
  ];
  // 표결 중인 안건이 있으면 거기가 지금이다. 없으면 마지막으로 지난 단계.
  const votingIndex = isClosed ? -1 : votes.findIndex((vote) => vote?.status === 'VOTING');
  const currentIndex =
    votingIndex === -1
      ? steps.map(({ isReached }) => isReached).lastIndexOf(true)
      : votingIndex + 2;
  return steps.map((step, index) => ({ ...step, isCurrent: index === currentIndex }));
}
