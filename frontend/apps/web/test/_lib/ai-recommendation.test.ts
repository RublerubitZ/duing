import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAiRecommendationEnabled } from '@/app/_lib/aiRecommendation';

afterEach(() => vi.unstubAllEnvs());

describe('isAiRecommendationEnabled', () => {
  it("값이 정확히 'true' 일 때만 켜진다", () => {
    vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', 'true');
    expect(isAiRecommendationEnabled()).toBe(true);
    for (const value of ['', 'false', '1']) {
      vi.stubEnv('NEXT_PUBLIC_AI_RECOMMENDATION_ENABLED', value);
      expect(isAiRecommendationEnabled()).toBe(false);
    }
  });
});
