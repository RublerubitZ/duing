'use client';

import Link from 'next/link';
import type { GlobalEventCard } from '@duing/types';

import { ImageWithFallback } from '@/app/_components/ImageWithFallback';
import { eventBadge, type EventWallItem } from '@/app/_lib/publicEvents';
import { toRoute } from '@/app/_lib/route';
import { formatEventRange } from '@/app/notices/_lib/eventFormat';

const CARD_CLASS =
  'block w-full rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-ink';

type Props = {
  event: EventWallItem;
  now: Date;
  onOpenGlobal: (globalEvent: GlobalEventCard) => void;
};

/** 포스터 벽의 한 칸 — 모든 카드가 같은 크기다. */
export function EventPosterCard({ event, now, onOpenGlobal }: Props) {
  const badge = eventBadge(event, now);
  const body = (
    <>
      <span className="relative block aspect-[3/4] overflow-hidden rounded-xl">
        {event.posterImageUrl ? (
          <ImageWithFallback src={event.posterImageUrl} alt="" loading="lazy" className="h-full w-full" />
        ) : (
          <span aria-hidden className="grid h-full w-full place-items-center bg-ink text-base font-bold text-paper">
            {event.hostName}
          </span>
        )}
        <span
          className={`absolute left-2 top-2 rounded-full bg-paper px-2 py-0.5 text-[11px] font-bold ${
            badge === '종료' ? 'text-charcoal-3' : 'text-ink-deep'
          }`}
        >
          {badge}
        </span>
      </span>
      <span className="mt-2.5 line-clamp-2 break-keep text-[15px] font-bold leading-snug text-ink [overflow-wrap:anywhere]">
        {event.title}
      </span>
      <span className="mt-1 block truncate text-[13px] text-charcoal-2">{event.hostName}</span>
      <span className="mt-0.5 block text-[12.5px] tabular-nums text-charcoal-3">
        {formatEventRange(event.startAt, event.endAt)}
      </span>
      {event.location && <span className="block truncate text-[12.5px] text-charcoal-3">{event.location}</span>}
    </>
  );

  if (event.source === 'club') {
    return (
      <Link href={toRoute(`/events/${event.eventId}`)} className={CARD_CLASS}>
        {body}
      </Link>
    );
  }
  const { globalEvent } = event;
  return (
    <button type="button" onClick={() => onOpenGlobal(globalEvent)} className={CARD_CLASS}>
      {body}
    </button>
  );
}
