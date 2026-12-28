'use client';

import { useRef, useState } from 'react';
import { todayKstDateString, useGlobalEventListQuery, usePublicEventListQuery } from '@duing/hooks';
import type { GlobalEventCard } from '@duing/types';

import { PageSegment } from '@/app/_components/PageSegment';
import { CALENDAR_FACILITY_SEGMENT_ITEMS } from '@/app/_lib/mainNav';
import { publicEventWindow, splitByEnd, toWallItems, type EventWallItem } from '@/app/_lib/publicEvents';
import { useRetrySuccessFocus } from '@/app/_lib/useRetrySuccessFocus';
import { EventDetailModal } from '@/app/calendar/_components/EventDetailModal';
import { toCalEvent_global } from '@/app/calendar/_lib/calendarMappers';
import { Skeleton } from '@/components/loading/Skeleton';

import { EventComposeEntry } from '../_components/EventComposeEntry';
import { EventPosterCard } from '../_components/EventPosterCard';

const PAST_STEP = 6;
const GRID_CLASS = 'grid grid-cols-2 gap-x-4 gap-y-8 md:grid-cols-4 md:gap-x-6';

export function EventsPage() {
  // useHydrated 없이 써도 된다 — 서버와 하이드레이션 첫 렌더는 늘 로딩이라 날짜에 기대는 내용을 그리지 않는다.
  const now = new Date();
  const eventWindow = publicEventWindow(todayKstDateString(now));
  const publicEvents = usePublicEventListQuery(eventWindow);
  const globalEvents = useGlobalEventListQuery(eventWindow);
  const [visiblePastCount, setVisiblePastCount] = useState(PAST_STEP);
  const [openedGlobal, setOpenedGlobal] = useState<GlobalEventCard | null>(null);

  // 실패 뒤 다시 받는 중(#1756) — 뼈대로 돌아가면 받은 행사와 누른 버튼이 사라진다.
  const isRetrying = [publicEvents, globalEvents].some(
    (query) => query.fetchStatus !== 'idle' && query.isFetchedAfterMount && query.data === undefined,
  );
  const isLoading = !isRetrying && (publicEvents.isLoading || globalEvents.isLoading);
  const isIncomplete = !publicEvents.data || !globalEvents.data;
  // 다시 시도가 성공하면 누른 버튼이 안내와 함께 사라진다 — 초점을 제목으로 옮긴다(#1776).
  const headingRef = useRef<HTMLHeadingElement>(null);
  const markRetry = useRetrySuccessFocus(headingRef, !isLoading && isIncomplete, isRetrying);
  const { upcoming, past } = splitByEnd(toWallItems(publicEvents.data ?? [], globalEvents.data ?? []), now);

  const renderCards = (events: EventWallItem[]) => (
    <ul className={GRID_CLASS}>
      {events.map((event) => (
        <li key={event.source === 'club' ? `club-${event.eventId}` : `global-${event.globalEvent.id}`} className="min-w-0">
          <EventPosterCard event={event} now={now} onOpenGlobal={setOpenedGlobal} />
        </li>
      ))}
    </ul>
  );

  return (
    <main className="mx-auto max-w-layout px-4 pb-24 pt-page-top sm:px-6 md:px-10">
      <PageSegment label="일정·시설" items={CALENDAR_FACILITY_SEGMENT_ITEMS} />
      <header className="mb-8 flex items-end justify-between gap-4">
        <div>
          <h1 ref={headingRef} tabIndex={-1} className="text-[26px] font-bold text-ink outline-none md:text-[32px]">
            행사
          </h1>
          <p className="mt-1.5 break-keep text-sm text-charcoal-2">동아리와 총동연이 여는, 누구나 갈 수 있는 행사예요.</p>
        </div>
        <EventComposeEntry />
      </header>

      {isLoading ? (
        <EventsSkeleton />
      ) : (
        <>
          {isIncomplete && (
            <p role="alert" className="mb-8 flex flex-wrap items-center gap-3 rounded-xl bg-coral/5 px-4 py-3 text-sm text-coral-deep">
              행사를 모두 불러오지 못했어요.
              <button
                type="button"
                aria-disabled={isRetrying || undefined}
                onClick={() => {
                  if (isRetrying) return;
                  markRetry();
                  void publicEvents.refetch({ cancelRefetch: false });
                  void globalEvents.refetch({ cancelRefetch: false });
                }}
                className="relative font-semibold underline before:absolute before:-inset-3"
              >
                {isRetrying ? '다시 불러오는 중' : '다시 시도'}
              </button>
            </p>
          )}

          {(upcoming.length > 0 || !isIncomplete) && (
            <section className="mb-14">
              <h2 className="mb-4 text-lg font-bold text-ink">다가오는 행사</h2>
              {upcoming.length > 0 ? renderCards(upcoming) : (
                <p className="rounded-xl bg-paper px-4 py-10 text-center text-sm text-charcoal-2">지금 예정된 행사가 없어요</p>
              )}
            </section>
          )}

          {past.length > 0 && (
            <section>
              <h2 className="mb-4 text-lg font-bold text-ink">지난 행사</h2>
              {renderCards(past.slice(0, visiblePastCount))}
              {past.length > visiblePastCount && (
                <div className="mt-8 text-center">
                  <button
                    type="button"
                    onClick={() => setVisiblePastCount((count) => count + PAST_STEP)}
                    className="btn btn-secondary btn-sm max-md:min-h-11"
                  >
                    더 보기
                  </button>
                </div>
              )}
            </section>
          )}
        </>
      )}

      {openedGlobal && (
        // 총동연 행사는 이 창 안에서 내용이 끝난다 — isAdmin 이 가르는 '원본 보기' 링크가 없다.
        <EventDetailModal event={toCalEvent_global(openedGlobal)} open onClose={() => setOpenedGlobal(null)} isAdmin={false} />
      )}
    </main>
  );
}

function EventsSkeleton() {
  return (
    <div role="status" aria-busy="true" aria-label="행사 불러오는 중" className={`${GRID_CLASS} animate-pulse motion-reduce:animate-none`}>
      {Array.from({ length: 8 }, (_, index) => (
        <div key={index} className="space-y-2">
          <Skeleton className="aspect-[3/4] w-full rounded-xl" />
          <Skeleton className="h-4 w-4/5" />
          <Skeleton className="h-3 w-1/2" />
        </div>
      ))}
    </div>
  );
}
