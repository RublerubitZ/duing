import type { MetadataRoute } from 'next';

import { fetchActiveClubIds, fetchPublicNoticeIds, fetchUpcomingPublicEventIds } from '@/app/_lib/public-content';
import { SITE_URL } from '@/app/_lib/site';

/**
 * 검색엔진 색인용 sitemap.xml 생성 (App Router 규약: app/sitemap.ts → /sitemap.xml).
 *
 * 공개 정적 라우트, 공개(ACTIVE) 동아리 상세, 공개 소식 상세(익명 기준 PUBLIC·미만료), 다가오는 공개 행사 상세를 담는다. 세 상세는
 * ISR 로 본문이 초기 HTML 에 들어가므로 색인 대상으로 제출한다 — 상세 URL 은 그 상세가 서버 렌더될 때만
 * 넣는다(빈 셸을 제출하면 얇은 콘텐츠 신호가 강해진다).
 * 재생성 주기는 24시간이다 — 주기가 지난 뒤 첫 요청은 직전 사이트맵을 받고 재생성은 백그라운드에서
 * 일어난다(새 동아리·소식은 그다음 요청부터 보인다). 빌드 국면 장애면 실패한 목록만 빠진 사이트맵이 다음
 * 재생성 때까지 남고, 런타임 재생성 장애는 한 목록만 실패해도 throw 해 직전 사이트맵을 유지한다(public-content.ts).
 * 갱신 시각(lastModified)은 넣지 않는다 — 정확한 값이 없고, 재생성 시각을 넣으면 매일 바뀐 것처럼 보인다.
 */
export const revalidate = 86400;

// 캠퍼스 일정(/calendar)과 행사 목록(/events)은 넣지 않는다 — 클라이언트 조회 화면이라 크롤러 HTML 에 내용이 없다(빈 셸 제출 금지, 위 주석).
// 메뉴·푸터 링크로는 계속 닿는다.
const STATIC_ROUTES: ReadonlyArray<{
  path: string;
  changeFrequency: MetadataRoute.Sitemap[number]['changeFrequency'];
  priority: number;
}> = [
  { path: '/', changeFrequency: 'daily', priority: 1 },
  { path: '/clubs', changeFrequency: 'daily', priority: 0.9 },
  { path: '/notices', changeFrequency: 'weekly', priority: 0.7 },
  { path: '/faq', changeFrequency: 'monthly', priority: 0.5 },
  { path: '/introduce', changeFrequency: 'monthly', priority: 0.6 },
  { path: '/terms', changeFrequency: 'yearly', priority: 0.3 },
];

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const staticEntries = STATIC_ROUTES.map((route) => ({
    url: `${SITE_URL}${route.path}`,
    changeFrequency: route.changeFrequency,
    priority: route.priority,
  }));
  const [clubIds, noticeIds, eventIds] = await Promise.all([
    fetchActiveClubIds(),
    fetchPublicNoticeIds(),
    fetchUpcomingPublicEventIds(),
  ]);
  const clubEntries = (clubIds ?? []).map((clubId) => ({
    url: `${SITE_URL}/clubs/${clubId}`,
    changeFrequency: 'weekly' as const,
    priority: 0.6,
  }));
  const noticeEntries = (noticeIds ?? []).map((noticeId) => ({
    url: `${SITE_URL}/notices/${noticeId}`,
    changeFrequency: 'weekly' as const,
    priority: 0.5,
  }));
  const eventEntries = (eventIds ?? []).map((eventId) => ({
    url: `${SITE_URL}/events/${eventId}`,
    changeFrequency: 'weekly' as const,
    priority: 0.5,
  }));
  return [...staticEntries, ...clubEntries, ...noticeEntries, ...eventEntries];
}
