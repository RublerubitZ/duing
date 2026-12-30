import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@duing/api';
import type { RecordRosterCheckPayload, RosterCheckStatus } from '@duing/types';
import { useApiClient } from './api-context';
import { clubQueryKeys } from './clubQueryKeys';
import { retryUnlessStatuses } from './retry';

// 404 는 API 가 아직 없다는 뜻이다(FE 선배포·BE 롤백 중) — 다시 물어도 같다.
const retryUnlessNotFound = retryUnlessStatuses(404);

/** 학기 부원 명단 점검 상태 — 회장·임원 전용. */
export function useClubRosterCheckQuery(clubId: number | undefined) {
  const client = useApiClient();
  return useQuery<RosterCheckStatus>({
    queryKey: clubId !== undefined ? clubQueryKeys.rosterCheck(clubId) : ['clubs', undefined, 'roster-check'],
    queryFn: () => {
      if (clubId === undefined) throw new Error('clubId is required');
      return client.clubs.rosterCheck(clubId);
    },
    enabled: clubId !== undefined,
    retry: retryUnlessNotFound,
  });
}

/** 이번 학기 점검을 끝냄(DONE)·숨김(SKIPPED)으로 기록한다. 이미 기록된 학기면 서버가 바꾸지 않고 204 를 준다. */
export function useRecordRosterCheckMutation(clubId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation<void, Error, RecordRosterCheckPayload>({
    mutationFn: (payload) => client.clubs.recordRosterCheck(clubId, payload),
    onSuccess: () => {
      // 다시 받기가 실패해도 끝낸 할 일이 홈에 남지 않게 먼저 바꿔 둔다.
      queryClient.setQueryData<RosterCheckStatus>(clubQueryKeys.rosterCheck(clubId), {
        pending: false,
        semesterYear: null,
        semesterTerm: null,
        endsOn: null,
      });
      void queryClient.invalidateQueries({ queryKey: clubQueryKeys.rosterCheck(clubId) });
    },
    onError: (recordError) => {
      // 409 = 점검 기간이 끝났거나 학기가 바뀌었다 — 홈에 옛 할 일이 남지 않게 다시 받는다.
      if (recordError instanceof ApiError && recordError.status === 409) {
        void queryClient.invalidateQueries({ queryKey: clubQueryKeys.rosterCheck(clubId) });
      }
    },
  });
}
