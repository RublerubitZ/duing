import { act } from '@testing-library/react';
import { vi } from 'vitest';

/** jsdom 에는 matchMedia 가 없다 — 768px 미만인지만 정해 스텁한다(걷기는 호출처의 vi.unstubAllGlobals()). resize 는 창을 연 채 화면을 돌리는 상황용. */
export function stubViewport(isMobile: boolean) {
  let isBelowMd = isMobile;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return query.includes('min-width') ? !isBelowMd : isBelowMd;
    },
    media: query,
    addEventListener: (_type: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => listeners.delete(listener),
  }));
  return {
    resize: (nextIsMobile: boolean) =>
      act(() => {
        isBelowMd = nextIsMobile;
        listeners.forEach((listener) => listener());
      }),
  };
}
