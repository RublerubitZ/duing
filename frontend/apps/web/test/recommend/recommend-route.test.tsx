import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({
  notFound: () => {
    throw new Error('NOT_FOUND');
  },
}));
vi.mock('@/app/recommend/_pages/RecommendPage', () => ({ RecommendPage: () => null }));

import Page from '@/app/recommend/page';

afterEach(() => vi.unstubAllEnvs());

describe('/recommend', () => {
  it('켜져 있을 때만 열리고, 꺼져 있으면 찾을 수 없음이다', () => {
    vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', 'true');
    expect(() => Page()).not.toThrow();

    vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', '');
    expect(() => Page()).toThrow('NOT_FOUND');
  });
});
