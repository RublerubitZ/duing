import { parseKstInstant } from '@duing/hooks/datetime';

type InterviewIcsArgs = {
  applicationId: number;
  clubName: string;
  startTime: string;
  endTime: string;
  location: string | null;
  now: Date;
};

// 2027-01-05T09:00:00.000Z → 20270105T090000Z. UTC 로 적으면 시간대 정의(VTIMEZONE)가 필요 없다.
const toIcsUtc = (instant: Date): string => instant.toISOString().replace(/[-:]|\.\d{3}/g, '');

const escapeText = (text: string): string => text.replace(/[\\;,]/g, '\\$&').replace(/\r\n|\r|\n/g, '\\n');

const utf8 = new TextEncoder();

/** 한 줄은 75바이트까지다(RFC 5545) — 넘으면 글자를 쪼개지 않고 접는다. 이어지는 줄은 공백 하나로 시작한다. */
const foldLine = (line: string): string => {
  let folded = '';
  let lineBytes = 0;
  for (const character of line) {
    const characterBytes = utf8.encode(character).length;
    if (lineBytes + characterBytes > 75) {
      folded += '\r\n ';
      lineBytes = 1;
    }
    folded += character;
    lineBytes += characterBytes;
  }
  return folded;
};

/** 면접 한 건을 담은 .ics 내용. UID 가 지원 건마다 고정이라 일정이 바뀐 뒤 다시 넣어도 같은 일정으로 읽힌다. */
export const buildInterviewIcs = ({ applicationId, clubName, startTime, endTime, location, now }: InterviewIcsArgs): string =>
  [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Duing//Interview//KO',
    'BEGIN:VEVENT',
    `UID:interview-${applicationId}@duing`,
    `DTSTAMP:${toIcsUtc(now)}`,
    `DTSTART:${toIcsUtc(parseKstInstant(startTime))}`,
    `DTEND:${toIcsUtc(parseKstInstant(endTime))}`,
    `SUMMARY:${escapeText(`${clubName} 면접`)}`,
    ...(location ? [`LOCATION:${escapeText(location)}`] : []),
    'END:VEVENT',
    'END:VCALENDAR',
  ]
    .map((line) => `${foldLine(line)}\r\n`)
    .join('');
