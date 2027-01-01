import type { ReactNode } from 'react';
import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { onlineManager, QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '../src/api-context';
import { clubQueryKeys } from '../src/clubQueryKeys';
import { useBulkUpdateClubMembersMutation, useClubMembersQuery } from '../src/clubs';

const CLUB_ID = 10;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

// 앱(providers.tsx)과 같은 연결 정책 — 'always' 라 재연결 때 다시 받는 것은 쿼리가 스스로 정한다.
function newQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: { retry: false, networkMode: 'always', refetchOnReconnect: false, staleTime: 30_000 },
      mutations: { retry: false, networkMode: 'always' },
    },
  });
}

function makeWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  };
}

let membersRequestCount = 0;
let isMembersDown = false;

const server = setupServer(
  http.get(`*/clubs/${CLUB_ID}/members`, () => {
    membersRequestCount += 1;
    if (isMembersDown) return HttpResponse.error();
    return HttpResponse.json({ ok: true, message: null, data: [] });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  membersRequestCount = 0;
  isMembersDown = false;
  onlineManager.setOnline(true);
});
afterAll(() => server.close());

describe('useBulkUpdateClubMembersMutation', () => {
  it('처리 결과를 그대로 돌려주고 명단을 무효화한다', async () => {
    server.use(
      http.patch(`*/clubs/${CLUB_ID}/members/bulk`, () =>
        HttpResponse.json({
          ok: true,
          message: null,
          data: { updated: 1, failures: [{ memberId: 6, reason: '동아리 멤버를 찾을 수 없습니다.' }] },
        }),
      ),
    );
    const queryClient = newQueryClient();
    queryClient.setQueryData(clubQueryKeys.members(CLUB_ID), []);
    const { result } = renderHook(() => useBulkUpdateClubMembersMutation(CLUB_ID), {
      wrapper: makeWrapper(queryClient),
    });

    const bulkResult = await act(() => result.current.mutateAsync({ action: 'PROMOTE', memberIds: [5, 6] }));

    expect(bulkResult).toEqual({
      updated: 1,
      failures: [{ memberId: 6, reason: '동아리 멤버를 찾을 수 없습니다.' }],
    });
    expect(queryClient.getQueryState(clubQueryKeys.members(CLUB_ID))?.isInvalidated).toBe(true);
  });

  it('응답이 끊겨 실패해도 명단을 다시 받는다 — 서버는 이미 처리했을 수 있다', async () => {
    server.use(http.patch(`*/clubs/${CLUB_ID}/members/bulk`, () => HttpResponse.error()));
    const { result } = renderHook(
      () => ({ members: useClubMembersQuery(CLUB_ID), bulkUpdate: useBulkUpdateClubMembersMutation(CLUB_ID) }),
      { wrapper: makeWrapper(newQueryClient()) },
    );
    await waitFor(() => expect(result.current.members.isSuccess).toBe(true));
    expect(membersRequestCount).toBe(1);

    await act(async () => {
      await expect(
        result.current.bulkUpdate.mutateAsync({ action: 'REMOVE', memberIds: [5] }),
      ).rejects.toThrow('인터넷 연결을 확인해주세요.');
    });

    await waitFor(() => expect(membersRequestCount).toBe(2));
  });
});

describe('useClubMembersQuery — 재연결', () => {
  async function reconnect() {
    await act(async () => {
      onlineManager.setOnline(false);
      onlineManager.setOnline(true);
    });
  }

  it('부원을 바꾼 뒤 명단을 다시 받지 못했으면 연결될 때 다시 받고, 아니면 받지 않는다', async () => {
    const queryClient = newQueryClient();
    const { result } = renderHook(() => useClubMembersQuery(CLUB_ID), { wrapper: makeWrapper(queryClient) });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));

    await reconnect();
    expect(result.current.fetchStatus).toBe('idle');
    expect(membersRequestCount).toBe(1);

    isMembersDown = true;
    await act(() => queryClient.invalidateQueries({ queryKey: clubQueryKeys.members(CLUB_ID) }));
    expect(membersRequestCount).toBe(2);
    expect(result.current.data).toEqual([]);

    isMembersDown = false;
    await reconnect();
    await waitFor(() => expect(membersRequestCount).toBe(3));
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
  });
});
