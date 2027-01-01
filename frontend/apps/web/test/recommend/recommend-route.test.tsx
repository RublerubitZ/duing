import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@/app/recommend/_pages/RecommendPage', () => ({ RecommendPage: () => null }));

import Page, { generateMetadata } from '@/app/recommend/page';

afterEach(() => vi.unstubAllEnvs());

describe('/recommend', () => {
  it('켜져 있을 때만 열리고, 꺼져 있으면 찾을 수 없음이다', () => {
    vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', 'true');
    expect(() => Page()).not.toThrow();

    vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', '');
    expect(() => Page()).toThrow('NOT_FOUND');
  });

  it('꺼져 있으면 탭 제목·설명에 기능 이름을 내지 않는다 — 색인 금지는 켜져 있을 때와 같다', () => {
    vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', 'true');
    expect(generateMetadata()).toEqual({
      title: 'AI 동아리 찾기 | 두잉',
      description: '끌리는 활동을 고르면 AI가 어울리는 동아리를 찾아 드려요.',
      robots: { index: false },
    });

    vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', '');
    expect(generateMetadata()).toEqual({ robots: { index: false } });
  });
});
