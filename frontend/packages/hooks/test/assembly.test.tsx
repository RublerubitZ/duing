import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { createApiClient } from '@duing/api';
import type { MyTaxiPot } from '@duing/types';
import { ApiClientProvider } from '../src/api-context';
import { useMyTaxiPotsQuery } from '../src/assembly';

beforeEach(() => {
  vi.useFakeTimers();
});
afterEach(() => {
  vi.useRealTimers();
});

const WAITING_POT: MyTaxiPot = {
  id: 1, origin: '정문', destination: '하양역', direction: 'TO_HOME', transport: 'TAXI', departAt: '2026-12-28T22:00:00', fare: 12300, note: null, status: 'OPEN',
  currentMembers: 1, maxMembers: 2, createdAt: '2026-12-28T19:00:00', role: 'CREATOR', openChatUrl: null, sponsorName: null,
};

it('재학생이 졸업생을 기다리는 동안은 10초, 매칭된 뒤에는 30초마다 묻는다', async () => {
  const client = createApiClient({ baseUrl: 'http://localhost/api/v1' });
  let taxiPot = WAITING_POT;
  const mine = vi.spyOn(client.assembly.taxiPots, 'mine').mockImplementation(async () => [taxiPot]);
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiClientProvider client={client}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiClientProvider>
  );
  const { unmount } = renderHook(() => useMyTaxiPotsQuery({ enabled: true }), { wrapper });
  const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

  await advance(100);
  expect(mine).toHaveBeenCalledTimes(1);

  taxiPot = { ...WAITING_POT, status: 'MATCHED', currentMembers: 2 };
  await advance(10_000);
  expect(mine).toHaveBeenCalledTimes(2);

  await advance(20_000);
  expect(mine).toHaveBeenCalledTimes(2);
  await advance(10_500);
  expect(mine).toHaveBeenCalledTimes(3);
  unmount();
});
