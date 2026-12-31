import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '../src/api-context';
import { bankQueryKeys } from '../src/bankQueryKeys';
import { useRemoveMemberMutation } from '../src/clubs';
import { feeQueryKeys } from '../src/feeQueryKeys';

const CLUB_ID = 10;
const OTHER_CLUB_ID = 11;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('부원 탈퇴 처리 뒤 회비 화면 캐시', () => {
  // 청구·거래 목록은 30초 동안 옛 응답을 그대로 쓴다 — 무효화하지 않으면 방금 나간 사람에게 '나간 부원' 표시가 없다.
  it.each([
    ['처리되면', () => new HttpResponse(null, { status: 204 })],
    ['이미 나간 사람이면(404)', () => HttpResponse.json({ ok: false, message: '없음', data: null }, { status: 404 })],
    ['응답이 끊기면', () => HttpResponse.error()],
  ])('%s 그 동아리의 청구·거래 목록만 무효화한다', async (_case, respond) => {
    server.use(http.delete(`*/clubs/${CLUB_ID}/members/3`, respond));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
    const bills = (clubId: number) => feeQueryKeys.bills(clubId, { page: 0, size: 20 });
    const transactions = bankQueryKeys.transactions(CLUB_ID, { page: 0, size: 20 });
    for (const queryKey of [bills(CLUB_ID), bills(OTHER_CLUB_ID), transactions]) {
      queryClient.setQueryData(queryKey, { content: [] });
    }
    const wrapper = ({ children }: { children: ReactNode }) => (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );

    const { result } = renderHook(() => useRemoveMemberMutation(CLUB_ID), { wrapper });
    await act(() => result.current.mutateAsync(3).catch(() => undefined));

    expect(queryClient.getQueryState(bills(CLUB_ID))?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(transactions)?.isInvalidated).toBe(true);
    expect(queryClient.getQueryState(bills(OTHER_CLUB_ID))?.isInvalidated).toBe(false);
  });
});
