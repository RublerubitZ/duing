import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { SubmitAssemblyVerificationPayload } from '@duing/api';
import type {
  AssemblyRideDirection,
  CreateTaxiPotPayload,
  MyTaxiPot,
  RecoverAssemblyVerificationPayload,
  SponsorTaxiPotPayload,
  TaxiPotSort,
} from '@duing/types';
import { useApiClient } from './api-context';
import { assemblyQueryKeys } from './assemblyQueryKeys';

const ASSEMBLY_REFETCH_INTERVAL_MS = 30_000;
const TAXI_POT_WAITING_REFETCH_INTERVAL_MS = 10_000;
const VERIFICATION_PENDING_REFETCH_INTERVAL_MS = 20_000;

// 총회 당일 현황판 — 30초마다 다시 받고, 탭이 가려지면 멈췄다가 다시 보이면 staleTime 과 무관하게 바로 받는다.
const LIVE_QUERY_OPTIONS = {
  refetchInterval: ASSEMBLY_REFETCH_INTERVAL_MS,
  refetchIntervalInBackground: false,
  refetchOnWindowFocus: 'always',
} as const;

export function useAssemblyQuery() {
  const client = useApiClient();
  return useQuery({
    queryKey: assemblyQueryKeys.public(),
    queryFn: () => client.assembly.get(),
    ...LIVE_QUERY_OPTIONS,
  });
}

/** 이 브라우저의 재학생 인증 상태 — 승인 대기 중에만 20초마다 다시 묻는다. */
export function useAssemblyVerificationsQuery() {
  const client = useApiClient();
  return useQuery({
    queryKey: assemblyQueryKeys.verifications(),
    queryFn: () => client.assembly.verification.me(),
    refetchInterval: (query) =>
      query.state.data?.some(({ status }) => status === 'PENDING') ? VERIFICATION_PENDING_REFETCH_INTERVAL_MS : false,
    refetchIntervalInBackground: false,
    refetchOnWindowFocus: 'always',
  });
}

export function useTaxiPotListQuery(sort: TaxiPotSort) {
  const client = useApiClient();
  return useQuery({
    queryKey: assemblyQueryKeys.taxiPots(sort),
    queryFn: () => client.assembly.taxiPots.list(sort),
    // 정렬을 바꾸는 동안 목록이 스켈레톤으로 무너지지 않게 직전 목록을 둔다.
    placeholderData: keepPreviousData,
    ...LIVE_QUERY_OPTIONS,
  });
}

/**
 * 재학생이 올린 택시팟(방향마다 최대 하나) — 미인증이면 항상 비어 있어 승인된 뒤에만 묻는다.
 * 졸업생을 기다리는 동안은 10초마다 물어 매칭을 바로 알린다.
 */
export function useMyTaxiPotsQuery({ enabled }: { enabled: boolean }) {
  const client = useApiClient();
  return useQuery({
    queryKey: assemblyQueryKeys.myTaxiPots(),
    queryFn: () => client.assembly.taxiPots.mine(),
    enabled,
    ...LIVE_QUERY_OPTIONS,
    refetchInterval: (query) =>
      query.state.data?.some(({ status }) => status === 'OPEN')
        ? TAXI_POT_WAITING_REFETCH_INTERVAL_MS
        : ASSEMBLY_REFETCH_INTERVAL_MS,
  });
}

/** 이 브라우저에서 후원 중인 택시팟들 — 후원 쿠키로만 판단하므로 인증과 무관하게 묻는다. */
export function useSponsoredTaxiPotsQuery() {
  const client = useApiClient();
  return useQuery({
    queryKey: assemblyQueryKeys.sponsoredTaxiPots(),
    queryFn: () => client.assembly.taxiPots.sponsored(),
    ...LIVE_QUERY_OPTIONS,
  });
}

export function useSponsorIntentQuery() {
  const client = useApiClient();
  return useQuery({
    queryKey: assemblyQueryKeys.sponsorIntent(),
    queryFn: () => client.assembly.sponsorIntent.get(),
    ...LIVE_QUERY_OPTIONS,
  });
}

// 인증·택시팟은 서로 물려 있다(후원 409·승인 취소·인증 삭제) — 성공이든 실패든 총회 조회를 모두 다시 받는다.
// 콜백이 재조회를 기다리지 않도록 프로미스는 돌려주지 않는다.
function useInvalidateAssembly() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries({ queryKey: assemblyQueryKeys.all });
  };
}

export function useSubmitAssemblyVerificationMutation() {
  const client = useApiClient();
  const invalidateAssembly = useInvalidateAssembly();
  return useMutation({
    mutationFn: (payload: SubmitAssemblyVerificationPayload) =>
      client.assembly.verification.submit(payload),
    onSettled: invalidateAssembly,
  });
}

export function useRecoverAssemblyVerificationMutation() {
  const client = useApiClient();
  const invalidateAssembly = useInvalidateAssembly();
  return useMutation({
    mutationFn: (payload: RecoverAssemblyVerificationPayload) =>
      client.assembly.verification.recover(payload),
    onSettled: invalidateAssembly,
  });
}

export function useDeleteAssemblyVerificationMutation() {
  const client = useApiClient();
  const invalidateAssembly = useInvalidateAssembly();
  return useMutation({
    mutationFn: (direction: AssemblyRideDirection) => client.assembly.verification.remove(direction),
    onSettled: invalidateAssembly,
  });
}

export function useCreateTaxiPotMutation() {
  const client = useApiClient();
  const invalidateAssembly = useInvalidateAssembly();
  return useMutation({
    mutationFn: (payload: CreateTaxiPotPayload) => client.assembly.taxiPots.create(payload),
    onSettled: invalidateAssembly,
  });
}

export function useCancelTaxiPotMutation() {
  const client = useApiClient();
  const invalidateAssembly = useInvalidateAssembly();
  return useMutation({
    mutationFn: (taxiPotId: number) => client.assembly.taxiPots.cancel(taxiPotId),
    onSettled: invalidateAssembly,
  });
}

export function useSponsorTaxiPotMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  const invalidateAssembly = useInvalidateAssembly();
  return useMutation({
    mutationFn: ({ taxiPotId, ...payload }: SponsorTaxiPotPayload & { taxiPotId: number }) =>
      client.assembly.taxiPots.sponsor(taxiPotId, payload),
    // 매칭된 순간부터 오픈채팅 링크가 응답에 실린다 — 재조회를 기다리지 않고 바로 보여 준다.
    onSuccess: (sponsoredTaxiPot) => {
      queryClient.setQueryData<MyTaxiPot[]>(assemblyQueryKeys.sponsoredTaxiPots(), (previous = []) => [
        sponsoredTaxiPot,
        ...previous.filter(({ id }) => id !== sponsoredTaxiPot.id),
      ]);
    },
    onSettled: invalidateAssembly,
  });
}

export function useCancelTaxiSponsorshipMutation() {
  const client = useApiClient();
  const invalidateAssembly = useInvalidateAssembly();
  return useMutation({
    mutationFn: (taxiPotId: number) => client.assembly.taxiPots.cancelSponsorship(taxiPotId),
    onSettled: invalidateAssembly,
  });
}

/** true = 후원 의사 밝히기, false = 거두기. */
export function useSponsorIntentMutation() {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (declared: boolean) =>
      declared ? client.assembly.sponsorIntent.declare() : client.assembly.sponsorIntent.withdraw(),
    // 버튼이 새 상태로 바뀔 때까지 잠겨 있도록 재조회를 기다린다.
    onSettled: () => queryClient.invalidateQueries({ queryKey: assemblyQueryKeys.sponsorIntent() }),
  });
}
