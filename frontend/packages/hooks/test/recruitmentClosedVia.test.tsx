import type { ReactNode } from 'react';
import { describe, it, expect, beforeAll, afterEach, afterAll } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '../src/api-context';
import { clubQueryKeys } from '../src/clubQueryKeys';
import { useClubRecruitmentClosedViaQuery, useCloseRecruitmentMutation } from '../src/recruitments';

const CLUB_ID = 10;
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
function newQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
}

const server = setupServer(
  http.get(`*/leader/clubs/${CLUB_ID}/recruitments/closed-via`, () =>
    HttpResponse.json({
      ok: true,
      message: null,
      data: [
        { recruitmentId: 3, closedVia: 'MANAGER' },
        { recruitmentId: 5, closedVia: 'AUTO' },
      ],
    }),
  ),
  http.patch('*/leader/recruitments/7/close', () => new HttpResponse(null, { status: 204 })),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('useClubRecruitmentClosedViaQuery', () => {
  it('모집 id 로 마감 경로를 찾는 Map 을 준다', async () => {
    const { result } = renderHook(() => useClubRecruitmentClosedViaQuery(CLUB_ID), {
      wrapper: makeWrapper(newQueryClient()),
    });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data?.get(3)).toBe('MANAGER');
    expect(result.current.data?.get(5)).toBe('AUTO');
    expect(result.current.data?.get(4)).toBeUndefined();
  });

  it('clubId 가 없으면 묻지 않는다 — 진행 중 모집 상세는 요청하지 않는다', () => {
    const { result } = renderHook(() => useClubRecruitmentClosedViaQuery(undefined), {
      wrapper: makeWrapper(newQueryClient()),
    });
    expect(result.current.fetchStatus).toBe('idle');
  });

  it('키가 동아리 모집 목록 아래라 운영진 마감 뒤 함께 낡는다 — 표기가 바로 갱신된다', async () => {
    const queryClient = newQueryClient();
    queryClient.setQueryData(clubQueryKeys.recruitmentClosedVia(CLUB_ID), []);
    const { result } = renderHook(() => useCloseRecruitmentMutation(7, CLUB_ID), {
      wrapper: makeWrapper(queryClient),
    });

    await act(() => result.current.mutateAsync());

    expect(queryClient.getQueryState(clubQueryKeys.recruitmentClosedVia(CLUB_ID))?.isInvalidated).toBe(true);
  });
});
