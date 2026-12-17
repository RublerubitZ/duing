import type { ReactNode } from 'react';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { act, renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '../src/api-context';
import { useAdminClubRegistrationQuery, useUpdateClubStatusMutation } from '../src/admin';
import { adminQueryKeys } from '../src/adminQueryKeys';

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

let registrationRequestCount = 0;
let registrationStatus = 200;
const server = setupServer(
  http.get('*/admin/clubs/7/registration', () => {
    registrationRequestCount += 1;
    return registrationStatus === 200
      ? HttpResponse.json({ ok: true, message: null, data: null })
      : HttpResponse.json({ ok: false, message: '오류', data: null }, { status: registrationStatus });
  }),
  http.patch('*/admin/clubs/7/status', () => new HttpResponse(null, { status: 204 })),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  registrationRequestCount = 0;
  registrationStatus = 200;
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function makeWrapper() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retryDelay: 0, refetchOnWindowFocus: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  }
  return { queryClient, wrapper: Wrapper };
}

describe('useAdminClubRegistrationQuery', () => {
  it('학생 신청이 아니면(200 + null) 성공한 null 이다', async () => {
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAdminClubRegistrationQuery(7), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.data).toBeNull();
  });

  it('404(삭제된 동아리·옛 백엔드)는 다시 묻지 않는다', async () => {
    registrationStatus = 404;
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAdminClubRegistrationQuery(7), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(registrationRequestCount).toBe(1);
  });

  it('그 밖의 오류는 전역 정책대로 한 번 다시 묻는다', async () => {
    registrationStatus = 500;
    const { wrapper } = makeWrapper();
    const { result } = renderHook(() => useAdminClubRegistrationQuery(7), { wrapper });
    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(registrationRequestCount).toBe(2);
  });

  it('키가 동아리 접두(clubsAll) 아래라 승인·거절(상태 변경)의 무효화가 신청 자료도 다시 부른다', async () => {
    expect(adminQueryKeys.clubRegistration(7)).toEqual([...adminQueryKeys.clubsAll, 'registration', 7]);
    const { wrapper } = makeWrapper();
    const { result } = renderHook(
      () => ({ registration: useAdminClubRegistrationQuery(7), statusMutation: useUpdateClubStatusMutation() }),
      { wrapper },
    );
    await waitFor(() => expect(result.current.registration.isSuccess).toBe(true));
    expect(registrationRequestCount).toBe(1);

    await act(async () => {
      await result.current.statusMutation.mutateAsync({ clubId: 7, payload: { status: 'ACTIVE' } });
    });
    await waitFor(() => expect(registrationRequestCount).toBe(2));
  });

  it('명단 개인정보라 화면을 떠나면 캐시에 남기지 않는다(gcTime 0)', async () => {
    const { queryClient, wrapper } = makeWrapper();
    const { result, unmount } = renderHook(() => useAdminClubRegistrationQuery(7), { wrapper });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    unmount();
    await waitFor(() =>
      expect(queryClient.getQueryCache().find({ queryKey: adminQueryKeys.clubRegistration(7) })).toBeUndefined(),
    );
  });
});
