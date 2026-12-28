import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider, type QueryKey } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';

import { adminQueryKeys } from '../src/adminQueryKeys';
import { ApiClientProvider } from '../src/api-context';
import { clubEventKeys } from '../src/clubEventQueryKeys';
import { useUpdateClubEventMutation } from '../src/clubEvents';
import { publicEventKeys } from '../src/publicEventQueryKeys';
import { useChangePublicEventHiddenMutation, usePublicEventDetailQuery } from '../src/publicEvents';

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const PUBLIC_LIST = publicEventKeys.list({ from: '2027-01-01', to: '2027-01-31' });
const ADMIN_LIST = adminQueryKeys.publicEventsList({ page: 0, size: 20 });
const CLUB_LIST = clubEventKeys.list(10, {});

function setup(...seededKeys: QueryKey[]) {
  const queryClient = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  for (const queryKey of seededKeys) queryClient.setQueryData(queryKey, []);
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiClientProvider>
  );
  const isStale = (queryKey: QueryKey) => queryClient.getQueryState(queryKey)?.isInvalidated;
  return { wrapper, isStale };
}

describe('공개 행사 캐시', () => {
  it('운영진이 일정을 고치면 공개 행사 목록도 다시 받는다', async () => {
    server.use(http.patch('*/clubs/10/events/99', () => new HttpResponse(null, { status: 204 })));
    const { wrapper, isStale } = setup(PUBLIC_LIST);
    const { result } = renderHook(() => useUpdateClubEventMutation(10), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ eventId: 99, payload: { isPublic: true } });
    });

    expect(isStale(PUBLIC_LIST)).toBe(true);
  });

  it('총동연이 내리면 총동연 목록·공개 목록·동아리 일정을 모두 다시 받는다', async () => {
    server.use(http.patch('*/admin/public-events/99/hidden', () => new HttpResponse(null, { status: 204 })));
    const { wrapper, isStale } = setup(ADMIN_LIST, PUBLIC_LIST, CLUB_LIST);
    const { result } = renderHook(() => useChangePublicEventHiddenMutation(), { wrapper });

    await act(async () => {
      await result.current.mutateAsync({ eventId: 99, payload: { hidden: true, reason: '확인 필요' } });
    });

    expect([ADMIN_LIST, PUBLIC_LIST, CLUB_LIST].map(isStale)).toEqual([true, true, true]);
  });

  it('다른 관리자가 먼저 처리해 409 가 와도 총동연 목록을 다시 받는다', async () => {
    server.use(
      http.patch('*/admin/public-events/99/hidden', () =>
        HttpResponse.json({ ok: false, message: '이미 처리된 행사입니다.', data: null }, { status: 409 }),
      ),
    );
    const { wrapper, isStale } = setup(ADMIN_LIST);
    const { result } = renderHook(() => useChangePublicEventHiddenMutation(), { wrapper });

    act(() => result.current.mutate({ eventId: 99, payload: { hidden: false } }));

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(isStale(ADMIN_LIST)).toBe(true);
  });

  it('볼 수 없는 행사(404)는 다시 묻지 않는다', async () => {
    let requestCount = 0;
    server.use(
      http.get('*/public-events/5', () => {
        requestCount += 1;
        return HttpResponse.json({ ok: false, message: '없음', data: null }, { status: 404 });
      }),
    );
    const { wrapper } = setup();
    const { result } = renderHook(() => usePublicEventDetailQuery(5), { wrapper });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(requestCount).toBe(1);
  });
});
