import { formatTimeKst } from '@duing/hooks';

import { bookingDateLabel } from '@/app/_lib/bookingDisplay';

import { formatDayRange, type ScheduleDay } from './roundProgress';
import { isAttending } from './roundSchedule';

type RoundNames = { clubName: string | null; roundTitle: string; location: string | null };

/** 운영진 단체방에 붙일 하루 명단 — 이름과 시간만 넣는다(학번·연락처는 넣지 않는다). 올 사람이 없으면 null. */
export function rosterText({ clubName, roundTitle, location, day }: RoundNames & { day: ScheduleDay }): string | null {
  const times = day.times
    .map(({ startTime, members }) => ({ startTime, names: members.filter(isAttending).map((member) => member.userName) }))
    .filter(({ names }) => names.length > 0);
  if (times.length === 0) return null;
  return [
    `[${clubName ? `${clubName} ` : ''}${roundTitle}]`,
    `${bookingDateLabel(day.dateKey)} ${location || '장소 미정'}`,
    ...times.map(({ startTime, names }) => `${formatTimeKst(startTime)} ${names.join(', ')}`),
  ].join('\n');
}

/** 확정한 뒤 지원자 단체방에 붙일 글 — 지원자 이름은 넣지 않는다. */
export function confirmedNoticeText({ clubName, roundTitle, location, days }: RoundNames & { days: ScheduleDay[] }): string {
  return [
    `${clubName ? `[${clubName}] ` : ''}${roundTitle} 일정이 정해졌습니다.`,
    `${formatDayRange(days)} · ${location || '장소 미정'}`,
    '두잉에 로그인해 마이페이지 > 지원현황에서 내 시간을 확인해 주세요.',
  ].join('\n');
}
