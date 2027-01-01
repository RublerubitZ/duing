import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { isAiRecommendationEnabled } from '@/app/_lib/aiRecommendation';

import { RecommendPage } from './_pages/RecommendPage';

export function generateMetadata(): Metadata {
  // 꺼져 있으면 "찾을 수 없음" 화면이다 — 탭 제목에 기능 이름을 남기지 않는다.
  if (!isAiRecommendationEnabled()) return { robots: { index: false } };
  return {
    title: 'AI 동아리 찾기 | 두잉',
    description: '끌리는 활동을 고르면 AI가 어울리는 동아리를 찾아 드려요.',
    // 로그인해야 쓰는 화면이라 검색 결과에 낼 내용이 없다.
    robots: { index: false },
  };
}

export default function Page() {
  if (!isAiRecommendationEnabled()) notFound();
  return <RecommendPage />;
}
