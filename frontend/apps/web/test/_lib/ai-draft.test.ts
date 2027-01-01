import { afterEach, describe, expect, it, vi } from 'vitest';
import { isAiDraftEnabled } from '@/app/_lib/aiDraft';

afterEach(() => vi.unstubAllEnvs());

describe('isAiDraftEnabled', () => {
  it("값이 정확히 'true' 일 때만 켜진다", () => {
    vi.stubEnv('NEXT_PUBLIC_AI_DRAFT_ENABLED', 'true');
    expect(isAiDraftEnabled()).toBe(true);
    for (const value of ['', 'false', '1']) {
      vi.stubEnv('NEXT_PUBLIC_AI_DRAFT_ENABLED', value);
      expect(isAiDraftEnabled()).toBe(false);
    }
  });
});
