import type { AssemblyPost, AssemblyQuorum } from '@duing/types';

import { AGENDA_VOTE_STATUS_LABELS, isDecidedStatus, parseAgendaItem } from './agendaVote';
import { noticeTime, QUORUM_REACHED_NOTICE_TITLE } from './assemblyView';

type NoticeTitle = Pick<AssemblyPost, 'title'>;

/** 의장이 개회를 선언한 뒤 관리자 '현황' 탭이 올리는 공지 제목. */
export const OPENED_NOTICE_TITLE = '개회 선언';
/** 관리자 '현황' 탭이 올리는 공지 제목 — 이 공지가 보이는 동안 총회를 마친 것으로 본다. */
export const CLOSED_NOTICE_TITLE = '폐회';
/** 제목이 이 말로 시작하는 공지는 공지 대신 '선언문·결의문' 구역에 보인다. */
export const FULL_TEXT_PREFIX = '[전문]';

export const isAssemblyClosed = (notices: readonly NoticeTitle[]) =>
  notices.some(({ title }) => title === CLOSED_NOTICE_TITLE);

/** 정족수를 채운 것만으로는 열린 것이 아니다 — 개회 선언 공지가 있거나 이미 표결에 들어갔을 때만. */
export const isAssemblyOpened = (agenda: readonly string[], notices: readonly NoticeTitle[]) =>
  notices.some(({ title }) => title === OPENED_NOTICE_TITLE) ||
  agenda.some((agendaItem) => parseAgendaItem(agendaItem).vote !== null);

export const isFullTextNotice = ({ title }: NoticeTitle) => title.startsWith(FULL_TEXT_PREFIX);

export const fullTextTitle = ({ title }: NoticeTitle) =>
  title.slice(FULL_TEXT_PREFIX.length).trim() || '전문';

export type AssemblyRecord = { time: string; label: string };

/** 시각이 적힌 일만 진행 순서대로 — 안건은 상정 순서를 따른다. */
export function assemblyTimeline(
  agenda: readonly string[],
  notices: readonly Pick<AssemblyPost, 'title' | 'body'>[],
): AssemblyRecord[] {
  const records = [
    { time: noticeTime(notices, QUORUM_REACHED_NOTICE_TITLE), label: '정족수 충족' },
    { time: noticeTime(notices, OPENED_NOTICE_TITLE), label: '개회 선언' },
    ...agenda.map((agendaItem, index) => {
      const { vote } = parseAgendaItem(agendaItem);
      return {
        time: vote?.decidedAt ?? null,
        label: vote ? `${index + 1}안건 ${AGENDA_VOTE_STATUS_LABELS[vote.status]}` : '',
      };
    }),
    { time: noticeTime(notices, CLOSED_NOTICE_TITLE), label: '폐회' },
  ];
  return records.flatMap(({ time, label }) => (time === null ? [] : [{ time, label }]));
}

/** 안건 앞의 단계 수 — 입장·정족수 충족·개회. */
const AGENDA_STEP_OFFSET = 3;

export type AssemblyStep = {
  label: string;
  /** 단계의 상태(개회 대기·발언 중·표결 중·개표 중·가결·부결). */
  detail: string | null;
  isReached: boolean;
  isCurrent: boolean;
};

/** 관리자가 이미 적은 값(인원·공지·표결 상태)만으로 진행 단계를 만든다 — 따로 입력하지 않는다. */
export function assemblySteps(
  agenda: readonly string[],
  notices: readonly NoticeTitle[],
  { current, target }: Pick<AssemblyQuorum, 'current' | 'target'>,
): AssemblyStep[] {
  const votes = agenda.map((agendaItem) => parseAgendaItem(agendaItem).vote);
  const isClosed = isAssemblyClosed(notices);
  const isOpened = isAssemblyOpened(agenda, notices);
  const isQuorumReached =
    isOpened ||
    (target !== null && current >= target) ||
    notices.some(({ title }) => title === QUORUM_REACHED_NOTICE_TITLE);
  const steps = [
    { label: '입장', detail: null, isReached: true },
    {
      label: '정족수 충족',
      detail: isQuorumReached && !isOpened && !isClosed ? '개회 대기' : null,
      isReached: isQuorumReached,
    },
    { label: '개회', detail: null, isReached: isOpened },
    ...votes.map((vote, index) => ({
      label: `${index + 1}안건`,
      // 단계 칸이 좁아 '상정·발언 중'은 줄여 적는다.
      detail:
        vote &&
        (vote.status === 'DISCUSSING' ? '발언 중' : AGENDA_VOTE_STATUS_LABELS[vote.status]),
      isReached: vote !== null,
    })),
    { label: '폐회', detail: null, isReached: isClosed },
  ];
  // 발언·표결·개표 중인 안건이 있으면 거기가 지금이다. 없으면 마지막으로 지난 단계.
  const activeIndex = isClosed
    ? -1
    : votes.findIndex((vote) => vote !== null && !isDecidedStatus(vote.status));
  const currentIndex =
    activeIndex === -1
      ? steps.map(({ isReached }) => isReached).lastIndexOf(true)
      : activeIndex + AGENDA_STEP_OFFSET;
  return steps.map((step, index) => ({ ...step, isCurrent: index === currentIndex }));
}
