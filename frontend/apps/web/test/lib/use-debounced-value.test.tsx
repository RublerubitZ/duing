import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { useDebouncedValue } from '@/app/_lib/useDebouncedValue';

afterEach(() => {
  vi.useRealTimers();
});

describe('useDebouncedValue', () => {
  it('값이 delay 동안 그대로일 때만 바뀐 값을 돌려준다', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }: { value: string }) => useDebouncedValue(value, 300), {
      initialProps: { value: '두' },
    });

    rerender({ value: '두잉' });
    act(() => {
      vi.advanceTimersByTime(299);
    });
    expect(result.current).toBe('두');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(result.current).toBe('두잉');
  });

  it('delay 안에 값이 또 바뀌면 마지막 값만 반영한다', () => {
    vi.useFakeTimers();
    const { result, rerender } = renderHook(({ value }: { value: string }) => useDebouncedValue(value, 300), {
      initialProps: { value: '' },
    });

    rerender({ value: '두' });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    rerender({ value: '두잉' });
    act(() => {
      vi.advanceTimersByTime(200);
    });
    expect(result.current).toBe('');

    act(() => {
      vi.advanceTimersByTime(100);
    });
    expect(result.current).toBe('두잉');
  });
});
