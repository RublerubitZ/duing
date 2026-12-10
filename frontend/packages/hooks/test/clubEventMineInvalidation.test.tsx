import type { ReactNode } from 'react';
import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import { renderHook, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '../src/api-context';
import { clubEventKeys } from '../src/clubEventQueryKeys';
import {
  useCreateClubEventMutation,
  useRemoveClubEventMutation,
  useUpdateClubEventMutation,
} from '../src/clubEvents';

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
function makeWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  };
}

const server = setupServer(
  http.post('*/clubs/10/events', () => HttpResponse.json({ ok: true, message: null, data: 99 })),
  http.patch('*/clubs/10/events/99', () => new HttpResponse(null, { status: 204 })),
  http.delete('*/clubs/10/events/99', () => new HttpResponse(null, { status: 204 })),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const eventPayload = {
  title: '정기모임',
  startAt: '2026-12-15T18:00:00',
  endAt: '2026-12-15T20:00:00',
};

function seededQueryClient() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const mineKey = clubEventKeys.mine({ from: '2026-12-01', to: '2026-12-31' });
  queryClient.setQueryData(mineKey, []);
  return { queryClient, mineKey };
}

// 캘린더의 내 동아리 묶음 조회는 동아리 축(byClub) 밖의 키라, 일정 쓰기 뒤 따로 무효화하지 않으면
// 작성한 운영진 본인의 캘린더에 최대 2분(staleTime) 동안 반영되지 않는다.
describe('동아리 일정 쓰기 뒤 내 동아리 일정 묶음 무효화', () => {
  it('생성 성공 시 무효화한다', async () => {
    const { queryClient, mineKey } = seededQueryClient();
    const { result } = renderHook(() => useCreateClubEventMutation(10), {
      wrapper: makeWrapper(queryClient),
    });
    await act(async () => {
      await result.current.mutateAsync(eventPayload);
    });
    expect(queryClient.getQueryState(mineKey)?.isInvalidated).toBe(true);
  });

  it('수정 성공 시 무효화한다', async () => {
    const { queryClient, mineKey } = seededQueryClient();
    const { result } = renderHook(() => useUpdateClubEventMutation(10), {
      wrapper: makeWrapper(queryClient),
    });
    await act(async () => {
      await result.current.mutateAsync({ eventId: 99, payload: eventPayload });
    });
    expect(queryClient.getQueryState(mineKey)?.isInvalidated).toBe(true);
  });

  it('삭제 성공 시 무효화한다', async () => {
    const { queryClient, mineKey } = seededQueryClient();
    const { result } = renderHook(() => useRemoveClubEventMutation(10), {
      wrapper: makeWrapper(queryClient),
    });
    await act(async () => {
      await result.current.mutateAsync(99);
    });
    expect(queryClient.getQueryState(mineKey)?.isInvalidated).toBe(true);
  });
});
