import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '@duing/api';
import type {
  BillSearchParams,
  CreateFeePolicyPayload,
  FeeAccount,
  FeeAccountPayload,
  FeeSummaryParams,
  GenerateBillsPayload,
  MyFeeSearchParams,
  RecordPaymentPayload,
  UpdateFeePolicyPayload,
} from '@duing/types';
import { useApiClient } from './api-context';
import { bankQueryKeys } from './bankQueryKeys';
import { feeQueryKeys } from './feeQueryKeys';
import { retryUnlessStatuses } from './retry';

// 영수증의 404(발급 불가)는 다시 물어도 같다. 인증 실패·타임아웃·재시도 상한은 전역 정책과 같다.
const retryUnlessNotFound = retryUnlessStatuses(404);

export function useClubFeePoliciesQuery(clubId: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: feeQueryKeys.policies(clubId),
    queryFn: () => client.leader.fees.listPolicies(clubId),
  });
}

export function useCreateFeePolicyMutation(clubId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: CreateFeePolicyPayload) => client.leader.fees.createPolicy(clubId, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: feeQueryKeys.policies(clubId) }),
  });
}

export function useUpdateFeePolicyMutation(clubId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ policyId, payload }: { policyId: number; payload: UpdateFeePolicyPayload }) =>
      client.leader.fees.updatePolicy(clubId, policyId, payload),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: feeQueryKeys.policies(clubId) }),
  });
}

export function useDeleteFeePolicyMutation(clubId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (policyId: number) => client.leader.fees.deletePolicy(clubId, policyId),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: feeQueryKeys.policies(clubId) }),
  });
}

/**
 * 동아리 청구 목록.
 * keepPreviousList: 쪽·조건을 바꾸는 동안 이전 목록을 자리 채움으로 남긴다 — 청구 탭 목록만 켠다(#1762).
 * 기본은 끈다 — 부원별로 부르는 수동 매칭(ManualMatchDialog)은 키가 바뀐 동안 이전 부원의 청구가 '적용 가능'으로
 * 보이면 입금을 다른 부원의 청구에 붙일 수 있다.
 */
export function useClubFeeBillsQuery(
  clubId: number,
  params: BillSearchParams,
  options: { keepPreviousList?: boolean } = {},
) {
  const client = useApiClient();
  return useQuery({
    queryKey: feeQueryKeys.bills(clubId, params),
    queryFn: () => client.leader.fees.listBills(clubId, params),
    ...(options.keepPreviousList ? { placeholderData: keepPreviousData } : {}),
  });
}

export function useGenerateBillsMutation(clubId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ policyId, payload }: { policyId: number; payload: GenerateBillsPayload }) =>
      client.leader.fees.generateBills(clubId, policyId, payload),
    // 동시 발행으로 created=0 이어도 청구가 존재할 수 있으므로 동아리 청구 목록 전체를 무효화한다(§9).
    // 수납 요약도 함께 — 운영진 홈의 연체·수납률이 발행 직후에도 맞게.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: feeQueryKeys.billsByClub(clubId) }),
        queryClient.invalidateQueries({ queryKey: feeQueryKeys.summaryByClub(clubId) }),
      ]),
  });
}

export function useCancelBillMutation(clubId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (billId: number) => client.leader.fees.cancelBill(clubId, billId),
    // 취소로 연체를 정리하고 돌아온 운영진 홈에 연체 행이 남지 않게 수납 요약도 무효화한다.
    onSuccess: () =>
      Promise.all([
        queryClient.invalidateQueries({ queryKey: feeQueryKeys.billsByClub(clubId) }),
        queryClient.invalidateQueries({ queryKey: feeQueryKeys.summaryByClub(clubId) }),
      ]),
  });
}

// 청구별 납부 내역 조회(VOIDED 행 포함, 기록 시각 순).
export function useBillPaymentsQuery(clubId: number, billId: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: feeQueryKeys.billPayments(clubId, billId),
    queryFn: () => client.leader.fees.payments.list(clubId, billId),
  });
}

export function useRecordPaymentMutation(clubId: number, billId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: RecordPaymentPayload) =>
      client.leader.fees.payments.record(clubId, billId, payload),
    // 납부 기록은 청구 잔액·납부 내역·수납 집계에 모두 영향을 준다.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: feeQueryKeys.billsByClub(clubId) });
      queryClient.invalidateQueries({ queryKey: feeQueryKeys.billPayments(clubId, billId) });
      queryClient.invalidateQueries({ queryKey: feeQueryKeys.summaryByClub(clubId) });
    },
  });
}

export function useVoidPaymentMutation(clubId: number, billId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ paymentId, reason }: { paymentId: number; reason?: string }) =>
      client.leader.fees.payments.void(clubId, billId, paymentId, reason),
    // 무효화도 청구 잔액·납부 내역·수납 집계에 모두 영향을 준다.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: feeQueryKeys.billsByClub(clubId) });
      queryClient.invalidateQueries({ queryKey: feeQueryKeys.billPayments(clubId, billId) });
      queryClient.invalidateQueries({ queryKey: feeQueryKeys.summaryByClub(clubId) });
    },
  });
}

// 동아리 수납 현황 집계 조회(billingPeriod/policyId 필터).
export function useClubFeeSummaryQuery(clubId: number, params: FeeSummaryParams) {
  const client = useApiClient();
  return useQuery({
    queryKey: feeQueryKeys.summary(clubId, params),
    queryFn: () => client.leader.fees.summary(clubId, params),
  });
}

export function useMyFeesQuery(params: MyFeeSearchParams) {
  const client = useApiClient();
  return useQuery({
    queryKey: feeQueryKeys.myFees(params),
    queryFn: () => client.my.fees(params),
  });
}

// 미등록(404)은 null 로 바꾼다 — React Query 는 재조회가 실패해도 받아 둔 data 를 남겨, 404 를 오류로 두면 지운 계좌가 계속 보인다.
async function nullIfNotRegistered(request: Promise<FeeAccount>): Promise<FeeAccount | null> {
  try {
    return await request;
  } catch (accountError) {
    if (accountError instanceof ApiError && accountError.status === 404) return null;
    throw accountError;
  }
}

// 운영진 회비 계좌 조회(편집용). 미등록이면 null — 호출부가 등록 폼을 노출한다.
export function useClubFeeAccountQuery(clubId: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: feeQueryKeys.account(clubId),
    queryFn: () => nullIfNotRegistered(client.leader.fees.account.get(clubId)),
  });
}

export function useUpsertFeeAccountMutation(clubId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: FeeAccountPayload) => client.leader.fees.account.upsert(clubId, payload),
    // 운영진/동아리원 조회 모두 무효화한다(같은 계좌를 다른 엔드포인트로 본다).
    // 계좌 은행이 BANK 자동매칭 사용 가능 여부(enabled)의 입력이므로 거래 탭 게이트도 함께 무효화한다.
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: feeQueryKeys.accountByClub(clubId) });
      queryClient.invalidateQueries({ queryKey: bankQueryKeys.matchingStatus(clubId) });
    },
  });
}

export function useDeleteFeeAccountMutation(clubId: number) {
  const client = useApiClient();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => client.leader.fees.account.remove(clubId),
    // 계좌 삭제는 BANK 자동매칭 사용 가능 여부(enabled)를 false 로 바꿀 수 있어 거래 탭 게이트도 함께 무효화한다.
    // 다른 운영진이 먼저 지웠을 때(404)도 다시 받아 옛 계좌를 비운다. 일시 오류에 다시 받으면 그 조회까지 실패해
    // 계좌 화면이 통째로 오류 안내로 바뀌므로 두고, 바로 다시 지울 수 있게 한다.
    onSettled: (_deleted, deleteError) => {
      if (deleteError && !(deleteError instanceof ApiError && deleteError.status === 404)) return;
      queryClient.invalidateQueries({ queryKey: feeQueryKeys.accountByClub(clubId) });
      queryClient.invalidateQueries({ queryKey: bankQueryKeys.matchingStatus(clubId) });
    },
  });
}

// 동아리원 회비 입금 계좌 조회(AC-4). 미등록이면 null.
export function useMemberFeeAccountQuery(clubId: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: feeQueryKeys.memberAccount(clubId),
    queryFn: () => nullIfNotRegistered(client.clubs.feeAccount(clubId)),
  });
}

// 총무 청구 영수증 조회. 발급 불가(납부 0건/취소)·타 동아리 청구는 404 → 재시도 없이 빈 상태로 surface.
export function useClubFeeReceiptQuery(clubId: number, billId: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: feeQueryKeys.receipt(clubId, billId),
    queryFn: () => client.leader.fees.receipt(clubId, billId),
    retry: retryUnlessNotFound,
  });
}

// 회원 본인 영수증 조회. 발급 불가(납부 0건/취소)·타인 청구는 404 → 재시도 없이 빈 상태로 surface.
export function useMyFeeReceiptQuery(billId: number) {
  const client = useApiClient();
  return useQuery({
    queryKey: feeQueryKeys.myReceipt(billId),
    queryFn: () => client.my.feeReceipt(billId),
    retry: retryUnlessNotFound,
  });
}
