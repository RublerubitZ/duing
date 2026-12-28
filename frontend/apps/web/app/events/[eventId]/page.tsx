import type { Metadata } from 'next';
import type { PublicClubEventDetail } from '@duing/types';
import { publicEventKeys } from '@duing/hooks/query-keys';

import { parsePositiveIdParam } from '@/app/_lib/idParam';
import { fetchPublicEventDetail, type PublicContent } from '@/app/_lib/public-content';
import { SeededQuery } from '@/app/_lib/SeededQuery';

import { publicEventMetadata } from '../_lib/publicEventMetadata';
import { PublicEventDetailPage } from './_pages/PublicEventDetailPage';

type Props = { params: Promise<{ eventId: string }> };

// 24시간 ISR — 소식 상세와 같은 처방(notices/[noticeId]/page.tsx 주석). 카카오톡 미리보기와 검색이 읽을 본문을 서버 HTML 에 담는다.
// 공개가 바뀌면 백엔드가 /api/internal/revalidate 로 바로 다시 그리게 한다. 그 요청이 실패해도 연 사람은 브라우저 재조회로 바로잡힌다.
// ⚠️ cookies()·headers()·searchParams 를 읽지 말 것 — 요청마다 함수가 도는 동적 라우트가 된다.
export const revalidate = 86400;

export function generateStaticParams() {
  return [];
}

async function loadEvent(rawEventId: string): Promise<PublicContent<PublicClubEventDetail>> {
  const eventId = parsePositiveIdParam(rawEventId);
  return eventId === null ? { status: 'notFound' } : fetchPublicEventDetail(eventId);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const content = await loadEvent((await params).eventId);
  // notFound() 를 쓰지 않는다 — "없음" 이 24시간 캐시되면 다시 공개해도 안 보인다. 셸은 브라우저가 다시 조회해 판정하고 색인에서만 뺀다.
  if (content.status === 'notFound') return { robots: { index: false, follow: true } };
  if (content.status === 'unavailable') return {};
  return publicEventMetadata(content.data);
}

export default async function Page({ params }: Props) {
  const content = await loadEvent((await params).eventId);
  if (content.status !== 'found') return <PublicEventDetailPage />;
  return (
    <SeededQuery queryKey={publicEventKeys.detail(content.data.id)} data={content.data}>
      <PublicEventDetailPage />
    </SeededQuery>
  );
}
