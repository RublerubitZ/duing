'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ApiError } from '@duing/api';
import { usePublicEventDetailQuery } from '@duing/hooks';

import { ClubLogo } from '@/app/_components/ClubLogo';
import { FavoriteToggleButton } from '@/app/_components/FavoriteToggleButton';
import { ImageWithFallback } from '@/app/_components/ImageWithFallback';
import { ResourceNotFound } from '@/app/_components/ResourceNotFound';
import { cn } from '@/app/_lib/cn';
import { parsePositiveIdParam } from '@/app/_lib/idParam';
import { eventBadge } from '@/app/_lib/publicEvents';
import { safeExternalHref, toRoute } from '@/app/_lib/route';
import { useDocumentTitle } from '@/app/_lib/useDocumentTitle';
import { useEntranceMotion } from '@/app/_lib/useEntranceMotion';
import { useHydrated } from '@/app/_lib/useHydrated';
import { useShareLink } from '@/app/_lib/useShareLink';
import { NoticeDetailTopBar } from '@/app/notices/_components/NoticeDetailTopBar';
import { NoticeImageLightbox } from '@/app/notices/_components/NoticeImageLightbox';
import { formatEventRange } from '@/app/notices/_lib/eventFormat';

import { PublicEventDetailSkeleton } from '../../_components/PublicEventDetailSkeleton';

export function PublicEventDetailPage() {
  const eventId = parsePositiveIdParam(useParams<{ eventId: string }>().eventId);
  const detail = usePublicEventDetailQuery(eventId);
  const event = detail.data;
  const { copied, share } = useShareLink();
  const [isZoomed, setIsZoomed] = useState(false);
  const hydrated = useHydrated();
  const playsEntrance = useEntranceMotion(detail.isLoading);
  useDocumentTitle(event?.title ?? null);

  if (detail.isLoading) return <PublicEventDetailSkeleton />;

  // 404 는 데이터가 있어도 "볼 수 없음" 이다 — 서버 HTML 을 받은 뒤 공개가 꺼진 경우가 재조회에서 드러난다.
  if (eventId === null || (detail.error instanceof ApiError && detail.error.status === 404)) {
    return (
      <div>
        <NoticeDetailTopBar fallbackHref="/events" />
        <ResourceNotFound
          title="이 행사는 지금 볼 수 없어요"
          description="공개가 끝났거나 지워진 행사예요."
          actionHref={toRoute('/events')}
          actionLabel="행사 목록으로"
        />
      </div>
    );
  }

  if (!event) {
    return (
      <div>
        <NoticeDetailTopBar fallbackHref="/events" />
        <p className="mx-auto max-w-[1120px] px-4 py-16 text-sm text-coral-deep sm:px-6 md:px-10">행사를 불러오지 못했어요.</p>
      </div>
    );
  }

  const applyHref = safeExternalHref(event.linkUrl);
  // 배지는 하이드레이션 뒤에만 — 서버 HTML 은 하루까지 묵어 '오늘'·'D-3' 이 틀린 글이 된다. 신청 버튼도 그 뒤에만 뺀다.
  const badge = hydrated ? eventBadge(event, new Date()) : null;

  return (
    <div>
      <NoticeDetailTopBar fallbackHref="/events" />
      <main className="mx-auto max-w-[1120px] px-4 pb-24 pt-2 sm:px-6 md:px-10 md:pt-page-top">
        {/* 제목·포스터는 등장 연출 밖 — 첫 화면의 가장 큰 요소가 투명하게 시작하면 LCP 가 늦게 잡힌다(소식 상세와 같다). */}
        <header className="mb-6 flex items-start justify-between gap-4 md:mb-8">
          <div className="min-w-0">
            <p className="flex min-h-[22px] items-center gap-2 text-[13px] font-semibold text-charcoal-2">
              <span className="truncate">{event.clubName}</span>
              {badge && (
                <span className="shrink-0 rounded-full bg-sage-mist px-2 py-0.5 text-[11px] font-bold text-ink-deep">
                  {badge}
                </span>
              )}
            </p>
            <h1 className="mt-1 break-keep text-[24px] font-bold leading-snug text-ink [overflow-wrap:anywhere] md:text-[32px]">
              {event.title}
            </h1>
          </div>
          {/* 모바일은 위 막대에 공유가 있다. */}
          <button type="button" onClick={share} className="btn btn-secondary btn-sm hidden shrink-0 md:inline-flex">
            {copied ? '링크 복사됨' : '공유'}
          </button>
        </header>

        <div className="grid items-start gap-8 md:grid-cols-[minmax(0,400px)_minmax(0,1fr)] md:gap-12">
          <button
            type="button"
            onClick={() => setIsZoomed(true)}
            aria-label={`${event.title} 포스터 크게 보기`}
            className="aspect-[3/4] w-full cursor-zoom-in overflow-hidden rounded-xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <ImageWithFallback src={event.posterImageUrl} alt="" objectFit="contain" className="h-full w-full" />
          </button>

          <div className={cn('min-w-0 space-y-6', playsEntrance && 'enter-content')}>
            <dl className="space-y-2 text-[15px]">
              <div className="flex gap-4">
                <dt className="w-9 shrink-0 font-semibold text-charcoal-3">일시</dt>
                <dd className="tabular-nums text-charcoal">{formatEventRange(event.startAt, event.endAt)}</dd>
              </div>
              <div className="flex gap-4">
                <dt className="w-9 shrink-0 font-semibold text-charcoal-3">장소</dt>
                <dd className="min-w-0 break-keep text-charcoal [overflow-wrap:anywhere]">{event.location}</dd>
              </div>
            </dl>

            <p className="whitespace-pre-wrap break-keep text-[15px] leading-[1.8] text-charcoal [overflow-wrap:anywhere]">
              {event.description}
            </p>

            {applyHref && badge !== '종료' && (
              <a href={applyHref} target="_blank" rel="noopener noreferrer" className="btn btn-primary w-full md:w-auto">
                신청·예매하러 가기
              </a>
            )}

            <section aria-label="행사를 여는 동아리" className="flex items-center gap-3 rounded-[18px] bg-paper p-4 forced-colors:border">
              <span className="relative grid h-12 w-12 shrink-0 place-items-center overflow-hidden rounded-xl bg-sage-mist font-bold text-ink">
                <ClubLogo logoUrl={event.clubLogoUrl} thumbnailUrl={event.clubLogoThumbnailUrl}>
                  <span aria-hidden>{Array.from(event.clubName)[0]}</span>
                </ClubLogo>
              </span>
              <span className="min-w-0 flex-1 truncate text-[15px] font-semibold text-ink">{event.clubName}</span>
              <FavoriteToggleButton clubId={event.clubId} className="relative before:absolute before:-inset-0.5" />
              <Link href={toRoute(`/clubs/${event.clubId}`)} className="btn btn-secondary btn-sm shrink-0 max-md:min-h-11">
                동아리 보기
              </Link>
            </section>
          </div>
        </div>
      </main>
      <NoticeImageLightbox
        image={isZoomed ? { src: event.posterImageUrl, alt: `${event.title} 포스터` } : null}
        onClose={() => setIsZoomed(false)}
      />
    </div>
  );
}
