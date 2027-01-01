import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useIsBelowMd } from '@/app/_lib/useIsBelowMd';

/** 폭으로 답하는 matchMedia — 쿼리를 글자가 아니라 뜻(min-width)으로 읽는다. */
function stubWidth(initialWidth: number) {
  let width = initialWidth;
  const listeners = new Set<() => void>();
  vi.stubGlobal('matchMedia', (query: string) => ({
    get matches() {
      return width >= Number(/\(min-width: (\d+)px\)/.exec(query)?.[1]);
    },
    addEventListener: (_type: string, onChange: () => void) => listeners.add(onChange),
    removeEventListener: (_type: string, onChange: () => void) => listeners.delete(onChange),
  }));
  return (nextWidth: number) => {
    width = nextWidth;
    listeners.forEach((onChange) => onChange());
  };
}

afterEach(() => vi.unstubAllGlobals());

describe('useIsBelowMd', () => {
  it('matchMedia 가 없는 환경은 데스크탑으로 본다', () => {
    expect(renderHook(() => useIsBelowMd()).result.current).toBe(false);
  });

  // 767.5 는 브라우저를 확대했을 때 나오는 폭이다 — CSS(md:)와 같은 쪽으로 읽어야 한다(#1480).
  it.each([
    [390, true],
    [767.5, true],
    [768, false],
  ])('%s px → %s', (width, expected) => {
    stubWidth(width);
    expect(renderHook(() => useIsBelowMd()).result.current).toBe(expected);
  });

  it('화면을 돌려 폭이 바뀌면 따라간다', () => {
    const resizeTo = stubWidth(390);
    const { result } = renderHook(() => useIsBelowMd());
    act(() => resizeTo(844));
    expect(result.current).toBe(false);
  });
});
