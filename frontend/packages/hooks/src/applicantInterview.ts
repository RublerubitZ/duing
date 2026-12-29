// 지원자 면접 진행 훅 — applicantInterview 클라이언트 그룹 소비.
// 쿼리키: interviewRoundKeys.myInterview(applicationId) (스펙 §10.1).
import type { RespondAvailabilityPayload } from '@duing/types';
import { ApiError } from '@duing/api';
import type { DuingApiClient } from '@duing/api';
import { useMutation, useQueries, useQuery, useQueryClient } from '@tanstack/react-query';
import { useApiClient } from './api-context';
import { applicationQueryKeys } from './applicationQueryKeys';
import { interviewRoundKeys } from './interviewRoundQueryKeys';

function myInterviewQueryOptions(client: DuingApiClient, applicationId: number) {
  return {
    queryKey: interviewRoundKeys.myInterview(applicationId),
    queryFn: () => client.applicantInterview.view(applicationId),
  };
}

/**
 * 지원자 본인의 면접 진행 단계 조회 (BE#7)
 * phase + 단계별 화면 데이터(슬롯·마감·일정)를 언래핑해 반환한다.
 * enabled 옵션: 모달이 열렸을 때만 fetch 하도록 호출부에서 제어 가능.
 */
export function useMyInterviewQuery(
  applicationId: number,
  options: { enabled?: boolean } = {},
) {
  const client = useApiClient();
  return useQuery({
    ...myInterviewQueryOptions(client, applicationId),
    enabled: options.enabled ?? true,
  });
}

/** 여러 지원의 면접 진행 단계를 한 번에 조회한다 — 결과는 넘긴 순서 그대로이고, 캐시는 useMyInterviewQuery 와 같다. */
export function useMyInterviewsQueries(applicationIds: number[]) {
  const client = useApiClient();
  return useQueries({
    queries: applicationIds.map((applicationId) => myInterviewQueryOptions(client, applicationId)),
  });
}

/**
 * 면접 가능 시간 응답 (BE#8 — XOR payload)
 * 성공 시:
 *   - interviewRoundKeys.myInterview(applicationId) invalidate (phase 갱신)
 *   - applicationQueryKeys.myDetail(applicationId) invalidate  (상세 잔여 면접 필드 동기화)
 * 거절(400 고른 시간이 지워짐·404 라운드 취소·제외·409 마감·배정 시작) 시: 화면이 옛 상태라는 뜻이라 myInterview + 지원 목록·상세 invalidate
 */
export function useRespondAvailabilityMutation(applicationId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: RespondAvailabilityPayload) =>
      client.applicantInterview.respond(applicationId, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({
        queryKey: interviewRoundKeys.myInterview(applicationId),
      });
      queryClient.invalidateQueries({
        queryKey: applicationQueryKeys.myDetail(applicationId),
      });
    },
    onError: (error) => {
      if (error instanceof ApiError && [400, 404, 409].includes(error.status)) {
        queryClient.invalidateQueries({ queryKey: interviewRoundKeys.myInterview(applicationId) });
        queryClient.invalidateQueries({ queryKey: applicationQueryKeys.allMyLists });
      }
    },
  });
}
