import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import type { RecordRosterCheckPayload, RosterCheckStatus } from '@duing/types';
import { ApiClientProvider } from '../src/api-context';
import { shouldRetryQuery } from '../src/retry';
import { useClubRosterCheckQuery, useRecordRosterCheckMutation } from '../src/rosterCheck';

const CLUB_ID = 10;
const BASE = 'http://localhost:8080/api/v1';
const ROSTER_CHECK_URL = `${BASE}/clubs/${CLUB_ID}/roster-check`;
const apiClient = createApiClient({ baseUrl: BASE });

function makeWrapper(queryClient: QueryClient) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  };
}

// 앱의 전역 재시도 정책(providers.tsx)에 대기만 없앤다 — 두 번째 요청이 나가면 바로 드러나게.
function newQueryClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: shouldRetryQuery, retryDelay: 0 } } });
}

const pendingStatus: RosterCheckStatus = { pending: true, semesterYear: 2027, semesterTerm: 1, endsOn: '2027-03-14' };
const closedStatus: RosterCheckStatus = { pending: false, semesterYear: null, semesterTerm: null, endsOn: null };
const donePayload: RecordRosterCheckPayload = { semesterYear: 2027, semesterTerm: 1, result: 'DONE' };
const failure = (status: number, code?: string) =>
  HttpResponse.json({ ok: false, data: null, message: '실패', code }, { status });

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe('useClubRosterCheckQuery', () => {
  it('점검 상태를 그대로 돌려준다', async () => {
    server.use(http.get(ROSTER_CHECK_URL, () => HttpResponse.json({ ok: true, message: null, data: pendingStatus })));

    const { result } = renderHook(() => useClubRosterCheckQuery(CLUB_ID), { wrapper: makeWrapper(newQueryClient()) });

    await waitFor(() => expect(result.current.data).toEqual(pendingStatus));
  });

  it('동아리가 정해지지 않았으면 조회하지 않는다', () => {
    const { result } = renderHook(() => useClubRosterCheckQuery(undefined), { wrapper: makeWrapper(newQueryClient()) });

    expect(result.current.fetchStatus).toBe('idle');
  });

  it.each([
    [404, '한 번만 부른다', 1],
    [500, '한 번 더 부른다', 2],
  ])('%s 는 %s', async (status, _description, expectedRequests) => {
    let requestCount = 0;
    server.use(
      http.get(ROSTER_CHECK_URL, () => {
        requestCount += 1;
        return failure(status);
      }),
    );

    const { result } = renderHook(() => useClubRosterCheckQuery(CLUB_ID), { wrapper: makeWrapper(newQueryClient()) });

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(requestCount).toBe(expectedRequests);
  });
});

describe('useRecordRosterCheckMutation', () => {
  /** 점검할 것이 있는 상태를 한 번 받아 둔 화면 — 기록 요청이 서버에 닿은 뒤에는 상태가 pending=false 로 바뀐다. */
  async function renderAfterFirstLoad(recordResponse: () => Response) {
    const requests: { status: number; sentBody: unknown } = { status: 0, sentBody: null };
    let currentStatus: RosterCheckStatus = pendingStatus;
    server.use(
      http.get(ROSTER_CHECK_URL, () => {
        requests.status += 1;
        return HttpResponse.json({ ok: true, message: null, data: currentStatus });
      }),
      http.put(ROSTER_CHECK_URL, async ({ request }) => {
        requests.sentBody = await request.json();
        currentStatus = closedStatus;
        return recordResponse();
      }),
    );
    const { result } = renderHook(
      () => ({ statusQuery: useClubRosterCheckQuery(CLUB_ID), record: useRecordRosterCheckMutation(CLUB_ID) }),
      { wrapper: makeWrapper(newQueryClient()) },
    );
    await waitFor(() => expect(result.current.statusQuery.data).toEqual(pendingStatus));
    return { result, requests };
  }

  it('기록하면 학기와 결과를 보내고 상태를 다시 받는다', async () => {
    const { result, requests } = await renderAfterFirstLoad(() => new HttpResponse(null, { status: 204 }));

    await act(() => result.current.record.mutateAsync(donePayload));

    expect(requests.sentBody).toEqual(donePayload);
    await waitFor(() => expect(result.current.statusQuery.data).toEqual(closedStatus));
    expect(requests.status).toBe(2);
  });

  it('기록한 뒤 다시 받기가 실패해도 점검할 것이 없는 상태로 남는다', async () => {
    const { result } = await renderAfterFirstLoad(() => {
      server.use(http.get(ROSTER_CHECK_URL, () => failure(500)));
      return new HttpResponse(null, { status: 204 });
    });

    await act(() => result.current.record.mutateAsync(donePayload));

    await waitFor(() => expect(result.current.statusQuery.isError).toBe(true));
    expect(result.current.statusQuery.data).toEqual(closedStatus);
  });

  it('기간이 아니면(409) 코드와 함께 실패하고 상태를 다시 받는다', async () => {
    const { result, requests } = await renderAfterFirstLoad(() => failure(409, 'ROSTER_CHECK_CLOSED'));

    await act(() =>
      expect(result.current.record.mutateAsync(donePayload)).rejects.toMatchObject({ status: 409, code: 'ROSTER_CHECK_CLOSED' }),
    );

    await waitFor(() => expect(result.current.statusQuery.data).toEqual(closedStatus));
    expect(requests.status).toBe(2);
  });

  it('그 밖의 실패(500)에는 상태를 다시 받지 않는다', async () => {
    const { result, requests } = await renderAfterFirstLoad(() => failure(500));

    await act(() => expect(result.current.record.mutateAsync(donePayload)).rejects.toMatchObject({ status: 500 }));

    expect(result.current.statusQuery.fetchStatus).toBe('idle');
    expect(requests.status).toBe(1);
  });
});
