import Link from 'next/link';

import { isAiRecommendationEnabled } from '@/app/_lib/aiRecommendation';
import { cn } from '@/app/_lib/cn';
import { toRoute } from '@/app/_lib/route';

/** PC 에서 검색 폼과 링크를 묶는 줄. 꺼져 있으면 묶지 않은 것과 같다 — 태블릿 폭에서 제목과 폼의 폭이 달라지지 않게. */
export const aiFinderRowClass = () =>
  isAiRecommendationEnabled()
    ? 'flex shrink-0 flex-col items-end gap-2 xl:flex-row xl:items-center xl:gap-3'
    : 'contents';

/** AI 동아리 추천으로 가는 링크. 꺼져 있으면 자리도 만들지 않는다. */
export function AiFinderLink({ className }: { className?: string }) {
  if (!isAiRecommendationEnabled()) return null;
  return (
    <Link href={toRoute('/recommend')} className={cn('btn btn-secondary', className)}>
      AI로 찾기
    </Link>
  );
}
