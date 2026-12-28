import type { AdminAssembly } from '@duing/types';

import {
  AGENDA_VOTE_STATUS_LABELS,
  hasVoteCounts,
  leadingShareText,
  parseAgendaItem,
  totalVotes,
  VOTE_COUNT_FIELDS,
} from '@/app/assembly/_lib/agendaVote';
import { OPENED_NOTICE_TITLE } from '@/app/assembly/_lib/assemblyProgress';
import {
  formatAssemblyDateTime,
  formatCount,
  noticeTime,
  QUORUM_REACHED_NOTICE_TITLE,
} from '@/app/assembly/_lib/assemblyView';

type Line = { text: string; size: number; weight: number; color: string; gapBefore: number };

const WIDTH = 1080;
const MIN_HEIGHT = 1350;
const MARGIN = 88;
const LINE_HEIGHT = 1.35;
// 캔버스는 Tailwind 토큰을 읽지 못한다 — tailwind.config.ts 의 ink-deep·cream·sage-soft 계열과 맞춘다.
const BACKGROUND = '#143025';
const CREAM = '#F6F3EC';
const MUTED = '#C9D6CB';

/** 이미지에 적을 글 — 화면에 이미 공개된 값만 쓴다. */
export function resultLines({ info, quorum, notices }: AdminAssembly): Line[] {
  const line = (text: string, size: number, weight: number, color: string, gapBefore: number) => ({
    text,
    size,
    weight,
    color,
    gapBefore,
  });
  const visibleNotices = notices.filter(({ visible }) => visible);
  const reachedTime = noticeTime(visibleNotices, QUORUM_REACHED_NOTICE_TITLE);
  const openedTime = noticeTime(visibleNotices, OPENED_NOTICE_TITLE);
  const whenWhere = [info.startsAt && formatAssemblyDateTime(info.startsAt), info.place];
  return [
    line('대구대학교 학생총회', 76, 800, CREAM, 0),
    line(whenWhere.filter(Boolean).join(' · '), 34, 500, MUTED, 20),
    line('모인 인원', 34, 600, MUTED, 72),
    line(`${formatCount(quorum.current)}명`, 132, 800, CREAM, 4),
    ...(quorum.target === null
      ? []
      : [
          line(
            `개회 정족수 ${formatCount(quorum.target)}명${reachedTime ? ` · ${reachedTime} 충족` : ''}${openedTime ? ` · ${openedTime} 개회` : ''}`,
            34,
            600,
            CREAM,
            8,
          ),
        ]),
    ...info.agenda.flatMap((agendaItem, index) => {
      const { title, vote } = parseAgendaItem(agendaItem);
      const countedVote = vote && hasVoteCounts(vote) ? vote : null;
      const leadingShare = countedVote && leadingShareText(countedVote);
      return [
        line(`${index + 1}. ${title}`, 38, 700, CREAM, 64),
        line(
          vote
            ? [AGENDA_VOTE_STATUS_LABELS[vote.status], leadingShare].filter(Boolean).join(' · ')
            : '표결 전',
          44,
          800,
          CREAM,
          14,
        ),
        line(
          countedVote
            ? [
                ...VOTE_COUNT_FIELDS.map(({ key, label }) => `${label} ${formatCount(countedVote[key])}`),
                `총 ${formatCount(totalVotes(countedVote))}표`,
              ].join(' · ')
            : '',
          34,
          600,
          MUTED,
          6,
        ),
      ];
    }),
    line('duings.com/assembly', 30, 600, MUTED, 84),
  ].filter(({ text }) => text !== '');
}

/** 띄어쓰기에서 줄을 나누고, 한 어절이 폭보다 길면 글자에서 나눈다. */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (value: string) => number,
): string[] {
  const rows: string[] = [];
  let row = '';
  for (const word of text.split(/\s+/)) {
    const joined = row ? `${row} ${word}` : word;
    if (measure(joined) <= maxWidth) {
      row = joined;
      continue;
    }
    if (row) rows.push(row);
    row = '';
    for (const character of word) {
      if (row && measure(row + character) > maxWidth) {
        rows.push(row);
        row = '';
      }
      row += character;
    }
  }
  return row ? [...rows, row] : rows;
}

/** 인스타그램 세로 비율(4:5) PNG. 안건이 많으면 아래로 늘어난다. */
export async function createResultImage(assembly: AdminAssembly): Promise<Blob> {
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d');
  if (context === null) throw new Error('이 브라우저에서는 이미지를 만들 수 없어요.');
  const { fontFamily } = getComputedStyle(document.body);
  const lines = resultLines(assembly);
  const fontOf = ({ size, weight }: Line) => `${weight} ${size}px ${fontFamily}`;
  // 글꼴을 못 받아도 기기 글꼴로 그린다.
  await Promise.allSettled(lines.map((line) => document.fonts.load(fontOf(line), line.text)));

  const rows = lines.flatMap((line) => {
    context.font = fontOf(line);
    return wrapText(line.text, WIDTH - MARGIN * 2, (value) => context.measureText(value).width).map(
      (text, index) => ({ ...line, text, gapBefore: index === 0 ? line.gapBefore : 0 }),
    );
  });
  const contentHeight = rows.reduce(
    (height, { size, gapBefore }) => height + gapBefore + size * LINE_HEIGHT,
    0,
  );
  canvas.width = WIDTH;
  canvas.height = Math.max(MIN_HEIGHT, Math.ceil(contentHeight + MARGIN * 2));
  context.fillStyle = BACKGROUND;
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.textBaseline = 'middle';
  let top = (canvas.height - contentHeight) / 2;
  for (const row of rows) {
    const height = row.size * LINE_HEIGHT;
    top += row.gapBefore;
    context.font = fontOf(row);
    context.fillStyle = row.color;
    context.fillText(row.text, MARGIN, top + height / 2);
    top += height;
  }
  const image = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (image === null) throw new Error('이미지를 만들지 못했어요. 다시 시도해주세요.');
  return image;
}
