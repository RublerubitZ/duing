import type { ReactNode } from 'react';
import { expect, it, vi } from 'vitest';
import { act, renderHook } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '../src/api-context';
import { applicationQueryKeys } from '../src/applicationQueryKeys';
import { interviewRoundKeys } from '../src/interviewRoundQueryKeys';
import { useNotificationSourceAwareReadMutation } from '../src/notifications';

// 결과 알림을 누르면 방금 본 지원 목록·상세·면접 단계를 다시 받아야 한다 — 아니면 30초 동안 결과 전 화면이 남는다.
it.each([
  ['APPLICATION_RESULT', true],
  ['INTERVIEW_SCHEDULED', false],
] as const)('%s 알림을 읽으면 내 지원의 재조회 여부는 %s 다', async (type, expectedInvalidated) => {
  const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
  vi.spyOn(apiClient.notifications, 'markRead').mockResolvedValue(undefined);
  const queryClient = new QueryClient();
  const seededKeys = [
    applicationQueryKeys.myList('ALL'),
    applicationQueryKeys.myDetail(7),
    interviewRoundKeys.myInterview(7),
  ];
  for (const queryKey of seededKeys) queryClient.setQueryData(queryKey, { seeded: true });
  // 운영진 화면의 면접 라운드는 지원자의 알림과 상관없다.
  queryClient.setQueryData(interviewRoundKeys.list(3), { seeded: true });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>{children}</ApiClientProvider>
    </QueryClientProvider>
  );
  const { result } = renderHook(() => useNotificationSourceAwareReadMutation(), { wrapper });

  await act(() => result.current.mutateAsync({ source: 'PERSONAL', id: 1, type }));

  expect(seededKeys.map((queryKey) => queryClient.getQueryState(queryKey)?.isInvalidated)).toEqual([
    expectedInvalidated,
    expectedInvalidated,
    expectedInvalidated,
  ]);
  expect(queryClient.getQueryState(interviewRoundKeys.list(3))?.isInvalidated).toBe(false);
});
