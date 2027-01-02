import type { ReactNode } from 'react';
import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '../src/api-context';
import { bankQueryKeys } from '../src/bankQueryKeys';
import { clubQueryKeys } from '../src/clubQueryKeys';
import { feeQueryKeys } from '../src/feeQueryKeys';
import { useBulkUpdateClubMembersMutation, useClubMembersQuery } from '../src/clubs';

const CLUB_ID = 10;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

function newQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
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

const server = setupServer(
  http.get(`*/clubs/${CLUB_ID}/members`, () => {
    membersRequestCount += 1;
    return HttpResponse.json({ ok: true, message: null, data: [] });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  server.resetHandlers();
  membersRequestCount = 0;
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

  it.each([
    ['탈퇴는 청구·거래 목록도 무효화한다 — 나간 부원 표시가 달라진다', 'REMOVE', true],
    ['승급은 청구·거래 목록을 건드리지 않는다', 'PROMOTE', false],
  ] as const)('%s', async (_title, action, isInvalidated) => {
    server.use(http.patch(`*/clubs/${CLUB_ID}/members/bulk`, () => HttpResponse.error()));
    const queryClient = newQueryClient();
    const moneyKeys = [feeQueryKeys.billsByClub(CLUB_ID), bankQueryKeys.transactionsByClub(CLUB_ID)];
    moneyKeys.forEach((queryKey) => queryClient.setQueryData(queryKey, []));
    const { result } = renderHook(() => useBulkUpdateClubMembersMutation(CLUB_ID), {
      wrapper: makeWrapper(queryClient),
    });

    await act(async () => {
      await expect(result.current.mutateAsync({ action, memberIds: [5] })).rejects.toThrow();
    });

    expect(moneyKeys.map((queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated)).toEqual([
      isInvalidated,
      isInvalidated,
    ]);
  });
});
