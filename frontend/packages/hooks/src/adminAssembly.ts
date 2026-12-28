import { useMutation, useQuery, useQueryClient, type QueryKey } from '@tanstack/react-query';
import type {
  AdminAssemblyPhotoKind,
  AdminAssemblyTaxiPotListParams,
  AdminAssemblyVerificationListParams,
  ChangeAdminAssemblyDonationStatusPayload,
  CreateAdminAssemblyPostPayload,
  SaveAdminAssemblyDonationPayload,
  SaveAdminAssemblyPrepaidPayload,
  UpdateAdminAssemblyInfoPayload,
  UpdateAdminAssemblyPostPayload,
  UpdateAdminAssemblyQuorumPayload,
  UpdateAdminAssemblySponsorshipPayload,
} from '@duing/types';

import { useApiClient } from './api-context';
import { adminQueryKeys } from './adminQueryKeys';
import { assemblyQueryKeys } from './assemblyQueryKeys';

/** 총회 현장에서 여러 관리자가 함께 고치고 새 신청이 계속 들어온다 — 보고 있는 화면만 20초마다 다시 받는다. */
const ASSEMBLY_REFETCH_INTERVAL_MS = 20_000;

export function useAdminAssemblyQuery() {
  const client = useApiClient();
  return useQuery({
    queryKey: adminQueryKeys.assembly(),
    queryFn: () => client.admin.assembly.get(),
    refetchInterval: ASSEMBLY_REFETCH_INTERVAL_MS,
    // 휴대폰 화면을 껐다 켠 직후 옛 인원을 보고 고치지 않게 한다.
    refetchOnWindowFocus: true,
  });
}

/** 저장이 성공하면 재조회가 끝난 뒤에 끝난다 — 화면이 초안을 비울 때 옛 값이 비치지 않게 한다. */
function useAssemblyMutation<TVariables, TResult>(
  mutationFn: (variables: TVariables) => Promise<TResult>,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: assemblyQueryKeys.public() });
      return queryClient.invalidateQueries({ queryKey: adminQueryKeys.assembly() });
    },
  });
}

export function useUpdateAdminAssemblyInfoMutation() {
  const client = useApiClient();
  return useAssemblyMutation((payload: UpdateAdminAssemblyInfoPayload) =>
    client.admin.assembly.updateInfo(payload),
  );
}

export function useUpdateAdminAssemblyQuorumMutation() {
  const client = useApiClient();
  return useAssemblyMutation((payload: UpdateAdminAssemblyQuorumPayload) =>
    client.admin.assembly.updateQuorum(payload),
  );
}

export function useUpdateAdminAssemblySponsorshipMutation() {
  const client = useApiClient();
  return useAssemblyMutation((payload: UpdateAdminAssemblySponsorshipPayload) =>
    client.admin.assembly.updateSponsorship(payload),
  );
}

/** prepaidId 가 null 이면 새로 만든다. */
export function useSaveAdminAssemblyPrepaidMutation() {
  const client = useApiClient();
  return useAssemblyMutation(
    async ({
      prepaidId,
      payload,
    }: {
      prepaidId: number | null;
      payload: SaveAdminAssemblyPrepaidPayload;
    }) => {
      if (prepaidId === null) await client.admin.assembly.createPrepaid(payload);
      else await client.admin.assembly.updatePrepaid(prepaidId, payload);
    },
  );
}

export function useDeleteAdminAssemblyPrepaidMutation() {
  const client = useApiClient();
  return useAssemblyMutation((prepaidId: number) => client.admin.assembly.removePrepaid(prepaidId));
}

export function useCreateAdminAssemblyPostMutation() {
  const client = useApiClient();
  return useAssemblyMutation((payload: CreateAdminAssemblyPostPayload) =>
    client.admin.assembly.createPost(payload),
  );
}

export function useUpdateAdminAssemblyPostMutation() {
  const client = useApiClient();
  return useAssemblyMutation(
    ({ postId, payload }: { postId: number; payload: UpdateAdminAssemblyPostPayload }) =>
      client.admin.assembly.updatePost(postId, payload),
  );
}

export function useDeleteAdminAssemblyPostMutation() {
  const client = useApiClient();
  return useAssemblyMutation((postId: number) => client.admin.assembly.removePost(postId));
}

/** donationId 가 null 이면 새로 만든다. */
export function useSaveAdminAssemblyDonationMutation() {
  const client = useApiClient();
  return useAssemblyMutation(
    async ({
      donationId,
      payload,
    }: {
      donationId: number | null;
      payload: SaveAdminAssemblyDonationPayload;
    }) => {
      if (donationId === null) await client.admin.assembly.createDonation(payload);
      else await client.admin.assembly.updateDonation(donationId, payload);
    },
  );
}

export function useChangeAdminAssemblyDonationStatusMutation() {
  const client = useApiClient();
  return useAssemblyMutation((payload: ChangeAdminAssemblyDonationStatusPayload) =>
    client.admin.assembly.changeDonationStatus(payload),
  );
}

export function useDeleteAdminAssemblyDonationMutation() {
  const client = useApiClient();
  return useAssemblyMutation((donationId: number) =>
    client.admin.assembly.removeDonation(donationId),
  );
}

export function useAdminAssemblyVerificationsQuery(params: AdminAssemblyVerificationListParams) {
  const client = useApiClient();
  return useQuery({
    queryKey: adminQueryKeys.assemblyVerifications(params),
    queryFn: () => client.admin.assembly.verifications(params),
    refetchInterval: ASSEMBLY_REFETCH_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });
}

/** 인증 사진 한 장 — 화면을 닫으면 캐시에서도 바로 지운다(gcTime 0). 처리하면 서버 사진이 지워지므로 다시 받지 않는다. */
export function useAdminAssemblyVerificationPhotoQuery(verificationId: number, kind: AdminAssemblyPhotoKind) {
  const client = useApiClient();
  return useQuery({
    queryKey: adminQueryKeys.assemblyVerificationPhoto(verificationId, kind),
    queryFn: () => client.admin.assembly.verificationPhoto(verificationId, kind),
    staleTime: Infinity,
    gcTime: 0,
  });
}

/** 실패(409 — 다른 관리자가 먼저 처리)해도 목록을 다시 받는다. 다음 신청으로 바로 넘어가게 재조회는 기다리지 않는다. */
function useRowActionMutation<TVariables>(
  mutationFn: (variables: TVariables) => Promise<void>,
  listKey: QueryKey,
) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn,
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: listKey });
    },
  });
}

export function useApproveAdminAssemblyVerificationMutation() {
  const client = useApiClient();
  return useRowActionMutation(
    (verificationId: number) => client.admin.assembly.approveVerification(verificationId),
    adminQueryKeys.assemblyVerificationsAll,
  );
}

export function useRejectAdminAssemblyVerificationMutation() {
  const client = useApiClient();
  return useRowActionMutation(
    ({ verificationId, reason }: { verificationId: number; reason: string }) =>
      client.admin.assembly.rejectVerification(verificationId, reason),
    adminQueryKeys.assemblyVerificationsAll,
  );
}

export function useAdminAssemblyTaxiPotsQuery(params: AdminAssemblyTaxiPotListParams) {
  const client = useApiClient();
  return useQuery({
    queryKey: adminQueryKeys.assemblyTaxiPots(params),
    queryFn: () => client.admin.assembly.taxiPots(params),
    refetchInterval: ASSEMBLY_REFETCH_INTERVAL_MS,
    refetchOnWindowFocus: true,
  });
}

export function useCloseAdminAssemblyTaxiPotMutation() {
  const client = useApiClient();
  return useRowActionMutation(
    ({ taxiPotId, reason }: { taxiPotId: number; reason: string | null }) =>
      client.admin.assembly.closeTaxiPot(taxiPotId, reason),
    adminQueryKeys.assemblyTaxiPotsAll,
  );
}
