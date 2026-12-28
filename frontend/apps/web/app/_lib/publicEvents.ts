import { addDaysIso, daysUntilKst, parseKstInstant } from '@duing/hooks';
import type { GlobalEventCard, PublicClubEventCard } from '@duing/types';

import { ddayLabel } from './dday';

type Schedule = { startAt: string; endAt: string };

const WINDOW_DAYS = 180;

/** 행사 목록과 동아리 상세가 같은 창을 쓴다 — 쿼리 키가 같아야 받은 것을 나눠 쓴다. */
export function publicEventWindow(todayIso: string): { from: string; to: string } {
  return { from: addDaysIso(todayIso, -WINDOW_DAYS), to: addDaysIso(todayIso, WINDOW_DAYS) };
}

const startTime = (event: Schedule) => parseKstInstant(event.startAt).getTime();
const endTime = (event: Schedule) => parseKstInstant(event.endAt).getTime();

export function splitByEnd<T extends Schedule>(events: readonly T[], now: Date): { upcoming: T[]; past: T[] } {
  const hasEnded = (event: T) => endTime(event) < now.getTime();
  return {
    // 시작 순으로만 세워도 이미 시작한(진행 중) 행사가 맨 앞에 온다.
    upcoming: events.filter((event) => !hasEnded(event)).sort((left, right) => startTime(left) - startTime(right)),
    past: events.filter(hasEnded).sort((left, right) => endTime(right) - endTime(left)),
  };
}

export function eventBadge(event: Schedule, now: Date): string {
  if (endTime(event) < now.getTime()) return '종료';
  if (startTime(event) <= now.getTime()) return '진행 중';
  const daysLeft = daysUntilKst(event.startAt, now);
  return daysLeft === 0 ? '오늘' : ddayLabel(daysLeft);
}

export type EventWallItem = Schedule & {
  title: string;
  hostName: string;
  location: string | null;
  posterImageUrl: string | null;
} & (
    | { source: 'club'; eventId: number }
    // 총동연 행사는 상세 화면이 없다 — 캘린더의 상세 창으로 연다.
    | { source: 'global'; globalEvent: GlobalEventCard }
  );

export function toWallItems(
  publicEvents: readonly PublicClubEventCard[],
  globalEvents: readonly GlobalEventCard[],
): EventWallItem[] {
  return [
    ...publicEvents.map(({ id, clubName, title, startAt, endAt, location, posterImageUrl }): EventWallItem => ({
      source: 'club', eventId: id, hostName: clubName, title, startAt, endAt, location, posterImageUrl,
    })),
    ...globalEvents
      .filter(({ category }) => category !== 'APPLICATION')
      .map((globalEvent): EventWallItem => ({
        source: 'global',
        globalEvent,
        hostName: '총동연',
        title: globalEvent.title,
        startAt: globalEvent.startAt,
        endAt: globalEvent.endAt,
        location: globalEvent.location,
        posterImageUrl: globalEvent.coverImageUrl,
      })),
  ];
}
