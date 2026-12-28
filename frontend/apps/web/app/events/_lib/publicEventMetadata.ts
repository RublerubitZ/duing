import type { Metadata } from 'next';
import type { PublicClubEventDetail } from '@duing/types';

import { toMetaDescription } from '@/app/_lib/metaDescription';
import { SITE_NAME } from '@/app/_lib/site';

export function publicEventMetadata(event: PublicClubEventDetail): Metadata {
  return {
    title: `${event.title} | 두잉`,
    description: toMetaDescription(event.description, `${event.clubName} 행사`),
    alternates: { canonical: `/events/${event.id}` },
    // 일부만 주면 얕은 병합이라 사이트 이름·큰 이미지 카드가 사라진다(app/layout.tsx 주석) — 루트와 같은 모양을 통째로 준다.
    openGraph: {
      type: 'website',
      siteName: SITE_NAME,
      locale: 'ko_KR',
      images: [{ url: event.posterImageUrl, alt: `${event.title} 포스터` }],
    },
    twitter: { card: 'summary_large_image', images: [event.posterImageUrl] },
  };
}
