import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '../src/api-context';
import { useClubFeeAccountQuery, useDeleteFeeAccountMutation, useMemberFeeAccountQuery } from '../src/fee';

const CLUB_ID = 7;
const ACCOUNT = { bank: 'KB', accountNumber: '123-45-678901', accountHolder: '이전회장' };
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

let registered = true;
let failWith500 = false;
const respondAccount = () => {
  if (failWith500) return HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 });
  return registered
    ? HttpResponse.json({ ok: true, data: ACCOUNT, message: null })
    : HttpResponse.json({ ok: false, data: null, message: '회비 계좌를 찾을 수 없습니다.' }, { status: 404 });
};
const server = setupServer(
  http.get(`*/leader/clubs/${CLUB_ID}/fee-account`, respondAccount),
  http.get(`*/clubs/${CLUB_ID}/fee-account`, respondAccount),
  http.delete(`*/leader/clubs/${CLUB_ID}/fee-account`, () => {
    if (failWith500) return HttpResponse.json({ ok: false, data: null, message: '서버 오류' }, { status: 500 });
    if (!registered) return HttpResponse.json({ ok: false, data: null, message: '회비 계좌를 찾을 수 없습니다.' }, { status: 404 });
    registered = false;
    return new HttpResponse(null, { status: 204 });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => {
  registered = true;
  failWith500 = false;
});
afterAll(() => server.close());

function renderAccountHooks() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  }
  const rendered = renderHook(
    () => ({
      leader: useClubFeeAccountQuery(CLUB_ID),
      member: useMemberFeeAccountQuery(CLUB_ID),
      remove: useDeleteFeeAccountMutation(CLUB_ID),
    }),
    { wrapper: Wrapper },
  );
  return { ...rendered, queryClient };
}

describe('회비 계좌 조회 — 미등록(404)은 오류가 아니라 null', () => {
  it('계좌를 지우면 운영진·부원 조회 모두 옛 계좌를 남기지 않는다', async () => {
    const { result } = renderAccountHooks();
    await waitFor(() => expect(result.current.leader.data).toEqual(ACCOUNT));
    await waitFor(() => expect(result.current.member.data).toEqual(ACCOUNT));

    await act(() => result.current.remove.mutateAsync());

    await waitFor(() => expect(result.current.leader.data).toBeNull());
    await waitFor(() => expect(result.current.member.data).toBeNull());
    expect(result.current.leader.isError).toBe(false);
  });

  it('다른 운영진이 먼저 지운 계좌를 지우려다 실패해도(404) 옛 계좌를 남기지 않는다', async () => {
    const { result } = renderAccountHooks();
    await waitFor(() => expect(result.current.leader.data).toEqual(ACCOUNT));

    registered = false;
    await act(() => result.current.remove.mutateAsync().catch(() => undefined));

    await waitFor(() => expect(result.current.leader.data).toBeNull());
  });

  it('일시 오류로 삭제가 실패하면 다시 받지 않는다 — 계좌 화면이 오류 안내로 바뀌지 않는다', async () => {
    const { result, queryClient } = renderAccountHooks();
    await waitFor(() => expect(result.current.leader.data).toEqual(ACCOUNT));
    await waitFor(() => expect(queryClient.isFetching()).toBe(0));

    failWith500 = true;
    await act(() => result.current.remove.mutateAsync().catch(() => undefined));

    // 다시 받는 중이거나 이미 실패한 조회가 없어야 한다 — 화면 값은 늦게 바뀔 수 있어 캐시를 직접 본다.
    expect(queryClient.isFetching()).toBe(0);
    expect(queryClient.getQueryCache().findAll({ predicate: (query) => query.state.status === 'error' })).toHaveLength(0);
  });

  it('404 가 아닌 실패는 오류로 두고 받아 둔 계좌를 남긴다', async () => {
    const { result } = renderAccountHooks();
    await waitFor(() => expect(result.current.leader.data).toEqual(ACCOUNT));

    // 읽은 값만 갱신을 알린다(React Query 의 추적) — 실패 전에 한 번 읽어 둔다.
    expect(result.current.leader.isError).toBe(false);

    failWith500 = true;
    await act(async () => {
      await result.current.leader.refetch();
    });

    await waitFor(() => expect(result.current.leader.isError).toBe(true));
    expect(result.current.leader.data).toEqual(ACCOUNT);
  });
});
