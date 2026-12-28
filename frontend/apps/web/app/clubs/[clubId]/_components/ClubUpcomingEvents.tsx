'use client';

import Link from 'next/link';
import { todayKstDateString, usePublicEventListQuery } from '@duing/hooks';

import { ImageWithFallback } from '@/app/_components/ImageWithFallback';
import { eventBadge, publicEventWindow, splitByEnd } from '@/app/_lib/publicEvents';
import { toRoute } from '@/app/_lib/route';
import { formatEventRange } from '@/app/notices/_lib/eventFormat';

/** 다가오는 공개 행사가 있을 때만, 가까운 3개까지 나온다. 곁들이는 칸이라 조회가 실패해도 조용히 비운다. */
export function ClubUpcomingEvents({ clubId }: { clubId: number }) {
  const now = new Date();
  const { data: publicEvents = [] } = usePublicEventListQuery(publicEventWindow(todayKstDateString(now)));
  const { upcoming } = splitByEnd(publicEvents.filter((event) => event.clubId === clubId), now);
  if (upcoming.length === 0) return null;

  return (
    <section aria-label="다가오는 행사" className="mb-6 md:mb-8">
      <h2 className="mb-3 text-base font-bold text-ink">다가오는 행사</h2>
      <ul className="space-y-2">
        {upcoming.slice(0, 3).map((event) => (
          <li key={event.id}>
            <Link
              href={toRoute(`/events/${event.id}`)}
              className="flex items-center gap-3 rounded-[14px] bg-paper p-3 focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink forced-colors:border"
            >
              <ImageWithFallback src={event.posterImageUrl} alt="" loading="lazy" className="aspect-[3/4] w-12 shrink-0 overflow-hidden rounded-md" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[15px] font-semibold text-ink">{event.title}</span>
                <span className="mt-0.5 block truncate text-[12.5px] text-charcoal-3">
                  {formatEventRange(event.startAt, event.endAt)} · {event.location}
                </span>
              </span>
              <span className="shrink-0 rounded-full bg-sage-mist px-2 py-0.5 text-[11px] font-bold text-ink-deep">
                {eventBadge(event, now)}
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
