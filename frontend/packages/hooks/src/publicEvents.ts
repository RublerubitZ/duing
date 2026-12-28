import { useMutation, useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type {
  AdminPublicEventSearchParams,
  ChangePublicEventHiddenPayload,
  EditPublicEventPayload,
  PublicEventListParams,
} from '@duing/types';
import { adminQueryKeys } from './adminQueryKeys';
import { useApiClient } from './api-context';
import { clubEventKeys } from './clubEventQueryKeys';
import { CALENDAR_STALE_TIME_MS } from './freshness';
import { publicEventKeys } from './publicEventQueryKeys';
import { retryUnlessStatuses } from './retry';

export function usePublicEventListQuery(params: PublicEventListParams) {
  const client = useApiClient();
  return useQuery({
    queryKey: publicEventKeys.list(params),
    queryFn: () => client.publicEvents.list(params),
    staleTime: CALENDAR_STALE_TIME_MS,
  });
}

/** 공개가 아닌 행사는 404 다 — 다시 물어도 같아 재시도하지 않는다. */
export function usePublicEventDetailQuery(eventId: number | null) {
  const client = useApiClient();
  return useQuery({
    queryKey: publicEventKeys.detail(eventId ?? -1),
    queryFn: () => {
      if (eventId === null) throw new Error('eventId is null');
      return client.publicEvents.get(eventId);
    },
    enabled: eventId !== null,
    staleTime: CALENDAR_STALE_TIME_MS,
    retry: retryUnlessStatuses(404),
  });
}

export function useAdminPublicEventListQuery(params: AdminPublicEventSearchParams) {
  const client = useApiClient();
  return useQuery({
    queryKey: adminQueryKeys.publicEventsList(params),
    queryFn: () => client.admin.publicEvents.list(params),
    staleTime: 15 * 1000,
  });
}

// 총동연이 고치거나 지우면 부원 일정과 총동연 캘린더도 함께 바뀐다.
// 실패해도 부른다 — 409(다른 관리자가 먼저 처리)와 시간 초과인데 서버는 저장한 경우가 바로 맞춰진다.
function refreshAfterModeration(queryClient: QueryClient) {
  for (const queryKey of [
    adminQueryKeys.publicEventsAll,
    adminQueryKeys.clubEventsAll,
    publicEventKeys.all,
    clubEventKeys.all,
  ]) {
    void queryClient.invalidateQueries({ queryKey });
  }
}

export function useEditPublicEventMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, payload }: { eventId: number; payload: EditPublicEventPayload }) =>
      client.admin.publicEvents.edit(eventId, payload),
    onSettled: () => refreshAfterModeration(queryClient),
  });
}

export function useChangePublicEventHiddenMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, payload }: { eventId: number; payload: ChangePublicEventHiddenPayload }) =>
      client.admin.publicEvents.changeHidden(eventId, payload),
    onSettled: () => refreshAfterModeration(queryClient),
  });
}

export function useDeletePublicEventMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ eventId, reason }: { eventId: number; reason: string }) =>
      client.admin.publicEvents.remove(eventId, reason),
    onSettled: () => refreshAfterModeration(queryClient),
  });
}
