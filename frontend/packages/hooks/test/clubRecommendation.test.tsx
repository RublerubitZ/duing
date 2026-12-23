import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { delay, http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '../src/api-context';
import {
  useClubRecommendationSession,
  useCreateClubRecommendationMutation,
  useIsFindingClubs,
  useWriteRecommendationWish,
} from '../src/clubRecommendation';

const recommendation = { recommendations: [{ club: { id: 1 }, quote: null }], remainingToday: 2 };
const server = setupServer(
  http.post('*/clubs/ai-recommendations', async () => {
    await delay(50);
    return HttpResponse.json({ ok: true, message: null, data: recommendation });
  }),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

function setUp() {
  const queryClient = new QueryClient();
  const wrapper = ({ children }: { children: ReactNode }) => (
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    </ApiClientProvider>
  );
  const renderSession = () => renderHook(() => useClubRecommendationSession(), { wrapper });
  const renderRequest = () => renderHook(() => useCreateClubRecommendationMutation(), { wrapper });
  return { queryClient, wrapper, renderSession, renderRequest };
}

describe('추천 화면이 기억하는 것', () => {
  it('받은 추천은 화면을 떠났다 돌아와도 있다', async () => {
    const { renderSession, renderRequest } = setUp();
    const firstVisit = renderSession();
    const request = renderRequest();

    act(() => request.result.current.mutate({ wish: '볼링' }));
    // 기다리는 동안 화면을 떠난다.
    firstVisit.unmount();
    await waitFor(() => expect(request.result.current.isSuccess).toBe(true));

    expect(renderSession().result.current.session.received?.recommendation).toEqual(recommendation);
  });

  it('화면을 떠난 사이 실패해도 보낸 답과 까닭이 남는다', async () => {
    server.use(
      http.post('*/clubs/ai-recommendations', () =>
        HttpResponse.json({ ok: false, message: '실패', data: null, code: 'AI_RECOMMENDATION_FAILED' }, { status: 502 }),
      ),
    );
    const { renderSession, renderRequest } = setUp();
    const firstVisit = renderSession();
    const request = renderRequest();

    act(() => request.result.current.mutate({ wish: '볼링' }));
    firstVisit.unmount();
    await waitFor(() => expect(request.result.current.isError).toBe(true));

    expect(renderSession().result.current.session.failed).toMatchObject({
      payload: { wish: '볼링' },
      error: { code: 'AI_RECOMMENDATION_FAILED' },
    });
  });

  it.each([200, 502])('기다리는 사이 로그아웃해 캐시가 비면 늦게 온 추천도 실패(보낸 글)도 남기지 않는다 — %d', async (status) => {
    server.use(
      http.post('*/clubs/ai-recommendations', async () => {
        await delay(50);
        return HttpResponse.json({ ok: status === 200, message: null, data: recommendation }, { status });
      }),
    );
    const { queryClient, renderSession, renderRequest } = setUp();
    const firstVisit = renderSession();
    const request = renderRequest();

    act(() => request.result.current.mutate({ wish: '볼링' }));
    firstVisit.unmount();
    act(() => queryClient.clear());
    await waitFor(() => expect(request.result.current.status).toBe(status === 200 ? 'success' : 'error'));

    expect(renderSession().result.current.session).toMatchObject({ received: null, failed: null });
  });

  it('보내는 동안만 기다리는 중이다', async () => {
    const { wrapper, renderRequest } = setUp();
    const finding = renderHook(() => useIsFindingClubs(), { wrapper });
    const request = renderRequest();
    expect(finding.result.current).toBe(false);

    act(() => request.result.current.mutate({ wish: '볼링' }));

    await waitFor(() => expect(finding.result.current).toBe(true));
    await waitFor(() => expect(finding.result.current).toBe(false));
  });

  it('탐색에서 넘긴 검색어는 직접 적기 칸에 채워지고, 보던 추천은 그대로다', async () => {
    const { wrapper, renderSession, renderRequest } = setUp();
    const visit = renderSession();
    const request = renderRequest();
    act(() => request.result.current.mutate({ wish: '볼링' }));
    await waitFor(() => expect(visit.result.current.session.received).not.toBeNull());

    const writeWish = renderHook(() => useWriteRecommendationWish(), { wrapper });
    act(() => {
      writeWish.result.current('별 보는 동아리');
    });

    await waitFor(() =>
      expect(visit.result.current.session).toMatchObject({ wish: '별 보는 동아리', isWishOpen: true }),
    );
    expect(visit.result.current.session.received?.recommendation).toEqual(recommendation);
  });
});
