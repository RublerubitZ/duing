import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { QueryClient } from '@tanstack/react-query';
import type { SubmitClubRegistrationPayload } from '@duing/types';
import { useApiClient } from './api-context';
import { clubRegistrationQueryKeys } from './clubRegistrationQueryKeys';
import { retryUnlessStatuses } from './retry';

// 404 는 API 가 아직 없다는 뜻이다(FE 선배포·BE 롤백 중) — 다시 물어도 같아 방문마다 요청만 두 배가 된다.
const retryUnlessNotFound = retryUnlessStatuses(404);

// 서버 이름 확인과 같은 상한(strip 뒤 100자) — 넘으면 서버가 400 이라 묻지 않는다.
const NAME_MAX_LENGTH = 100;

// 제출·취소 뒤 — 요약·이름 확인·상세를 모두 무효화한다(켜진 조회만 다시 받는다).
// 성공했을 때만 명단을 복호화한 상세 캐시를 지운다(옛 신청의 명단을 다시 받지 않는다, 개인정보 최소화). 지우기를 먼저 해야
// all 무효화가 상세를 다시 부르지 않는다. 상세를 보는 곳은 현황 화면뿐이고(다시 신청 화면은 받아 둔 상세를 넘겨받아 쓰며,
// 현황이 내려가면 gcTime 0 으로 상세 캐시도 비워진다), 취소가 실패하면 그 현황이 남는다 — 취소를 누른 뒤로는 상세 조회가 꺼져
// 있어 지우면 다시 받지 못하고 제출 내용과 '고쳐서 다시 신청'을 잃는다. 그래서 실패 때는 무효화만 한다.
function refreshAfterChange(queryClient: QueryClient, succeeded: boolean) {
  if (succeeded) queryClient.removeQueries({ queryKey: clubRegistrationQueryKeys.details });
  return queryClient.invalidateQueries({ queryKey: clubRegistrationQueryKeys.all });
}

export function useMyClubRegistrationQuery() {
  const client = useApiClient();
  return useQuery({
    queryKey: clubRegistrationQueryKeys.mine,
    queryFn: () => client.clubRegistrations.getMine(),
    retry: retryUnlessNotFound,
    // 앱 기본값(끔)을 덮는다 — 같은 주소로 가는 결과 알림을 눌러도 화면이 다시 마운트되지 않아, 띄워 둔 현황이 심사 중에 머물지 않게.
    refetchOnWindowFocus: true,
  });
}

/** 명단·지도교수를 복호화해 받는 조회 — 필요한 화면에서만 켠다(반려 현황의 '다시 신청'). */
export function useMyClubRegistrationDetailsQuery(enabled: boolean) {
  const client = useApiClient();
  return useQuery({
    queryKey: clubRegistrationQueryKeys.details,
    queryFn: () => client.clubRegistrations.getMineDetails(),
    enabled,
    retry: retryUnlessNotFound,
    // 결과가 명단 원본 개인정보라 기본값(5분)이면 화면을 떠나도 캐시에 상주한다 — 옵저버가 떨어지는 즉시 버린다(admin.ts useAdminUserPhoneMutation 전례).
    gcTime: 0,
  });
}

export function useClubRegistrationNameCheckQuery(name: string) {
  const client = useApiClient();
  const trimmedName = name.trim();
  return useQuery({
    queryKey: clubRegistrationQueryKeys.nameCheck(trimmedName),
    queryFn: () => client.clubRegistrations.checkName(trimmedName),
    enabled: trimmedName.length > 0 && trimmedName.length <= NAME_MAX_LENGTH,
    retry: retryUnlessNotFound,
  });
}

export function useSubmitClubRegistrationMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: SubmitClubRegistrationPayload) => client.clubRegistrations.submit(payload),
    // 보낸 값(명단 개인정보)이 뮤테이션 캐시에 남지 않게 — 신청 화면이 사라지면 바로 비운다(상세 조회의 gcTime 0 과 같은 뜻).
    gcTime: 0,
    // 성공·실패 모두 다시 받는다(시간 초과인데 서버는 커밋한 경우 대비). 재조회는 기다리지 않는다 —
    // 신청서는 성공 직후 완료 화면으로 바뀌어야 하는데, 기다리면 그 사이 요약이 '심사 중'으로 바뀌어 현황 화면이 먼저 스친다.
    onSettled: (_created, submitError) => {
      refreshAfterChange(queryClient, submitError === null);
    },
  });
}

export function useCancelClubRegistrationMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => client.clubRegistrations.cancel(),
    // 요약 재조회까지 기다린다 — 확인 창이 '취소 중'으로 남아 있다가 요약이 비는 순간 화면이 신청서로 바뀐다.
    onSettled: (_cancelled, cancelError) => refreshAfterChange(queryClient, cancelError === null),
  });
}
