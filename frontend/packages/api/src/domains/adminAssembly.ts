import type { KyInstance, ResponsePromise } from 'ky';
import type {
  AdminAssembly,
  AdminAssemblyPhotoKind,
  AdminAssemblyTaxiPot,
  AdminAssemblyTaxiPotListParams,
  AdminAssemblyVerification,
  AdminAssemblyVerificationListParams,
  ChangeAdminAssemblyDonationStatusPayload,
  CreateAdminAssemblyPostPayload,
  PageResponse,
  SaveAdminAssemblyDonationPayload,
  SaveAdminAssemblyPrepaidPayload,
  UpdateAdminAssemblyInfoPayload,
  UpdateAdminAssemblyPostPayload,
  UpdateAdminAssemblyQuorumPayload,
  UpdateAdminAssemblySponsorshipPayload,
} from '@duing/types';
import { cleanParams } from '../http';

// === 학생총회 관리(총동연) — /admin/assembly ===
export type AdminAssemblyApi = {
  // 숨긴 공지·FAQ·선결제와 정족수 변경 이력(최신 50)까지 한 응답으로 받는다.
  get(): Promise<AdminAssembly>;
  // 전체 교체 — 빠진 값은 지워진다.
  updateInfo(payload: UpdateAdminAssemblyInfoPayload): Promise<void>;
  // expected* 가 서버의 지금 값과 다르면 409.
  updateQuorum(payload: UpdateAdminAssemblyQuorumPayload): Promise<void>;
  updateSponsorship(payload: UpdateAdminAssemblySponsorshipPayload): Promise<void>;
  createPrepaid(payload: SaveAdminAssemblyPrepaidPayload): Promise<number>;
  updatePrepaid(prepaidId: number, payload: SaveAdminAssemblyPrepaidPayload): Promise<void>;
  removePrepaid(prepaidId: number): Promise<void>;
  createPost(payload: CreateAdminAssemblyPostPayload): Promise<number>;
  updatePost(postId: number, payload: UpdateAdminAssemblyPostPayload): Promise<void>;
  removePost(postId: number): Promise<void>;
  createDonation(payload: SaveAdminAssemblyDonationPayload): Promise<number>;
  updateDonation(donationId: number, payload: SaveAdminAssemblyDonationPayload): Promise<void>;
  // 상태만 바꾼다 — 다른 관리자가 고치던 내용을 되돌리지 않는다.
  changeDonationStatus(payload: ChangeAdminAssemblyDonationStatusPayload): Promise<void>;
  removeDonation(donationId: number): Promise<void>;
  // PENDING 은 오래된 순, 나머지는 최신순.
  verifications(
    params: AdminAssemblyVerificationListParams,
  ): Promise<PageResponse<AdminAssemblyVerification>>;
  // 원본 이미지 바이트(비 ApiResponse) — 승인·거절 뒤에는 지워져 404.
  verificationPhoto(verificationId: number, kind: AdminAssemblyPhotoKind): Promise<Blob>;
  approveVerification(verificationId: number): Promise<void>;
  rejectVerification(verificationId: number, reason: string): Promise<void>;
  taxiPots(params: AdminAssemblyTaxiPotListParams): Promise<PageResponse<AdminAssemblyTaxiPot>>;
  closeTaxiPot(taxiPotId: number, reason: string | null): Promise<void>;
};

export function createAdminAssemblyApi(deps: {
  http: KyInstance;
  jsonOk: <T>(promise: ResponsePromise) => Promise<T>;
  jsonVoid: (promise: ResponsePromise) => Promise<void>;
  blobOk: (promise: ResponsePromise) => Promise<Blob>;
}): AdminAssemblyApi {
  const { http, jsonOk, jsonVoid, blobOk } = deps;
  return {
    // 후원 목록은 뒤에 더한 값이라, 서버보다 화면이 먼저 배포된 몇 분 동안은 응답에 없다.
    get: async () => {
      const assembly = await jsonOk<AdminAssembly>(http.get('admin/assembly'));
      return { ...assembly, donations: assembly.donations ?? [] };
    },
    updateInfo: (payload) => jsonVoid(http.put('admin/assembly/info', { json: payload })),
    updateQuorum: (payload) => jsonVoid(http.put('admin/assembly/quorum', { json: payload })),
    updateSponsorship: (payload) =>
      jsonVoid(http.put('admin/assembly/sponsorship', { json: payload })),
    createPrepaid: (payload) =>
      jsonOk<number>(http.post('admin/assembly/prepaids', { json: payload })),
    updatePrepaid: (prepaidId, payload) =>
      jsonVoid(http.put(`admin/assembly/prepaids/${prepaidId}`, { json: payload })),
    removePrepaid: (prepaidId) => jsonVoid(http.delete(`admin/assembly/prepaids/${prepaidId}`)),
    createPost: (payload) => jsonOk<number>(http.post('admin/assembly/posts', { json: payload })),
    updatePost: (postId, payload) =>
      jsonVoid(http.put(`admin/assembly/posts/${postId}`, { json: payload })),
    removePost: (postId) => jsonVoid(http.delete(`admin/assembly/posts/${postId}`)),
    createDonation: (payload) =>
      jsonOk<number>(http.post('admin/assembly/donations', { json: payload })),
    updateDonation: (donationId, payload) =>
      jsonVoid(http.put(`admin/assembly/donations/${donationId}`, { json: payload })),
    changeDonationStatus: ({ donationId, status }) =>
      jsonVoid(http.put(`admin/assembly/donations/${donationId}/status`, { json: { status } })),
    removeDonation: (donationId) => jsonVoid(http.delete(`admin/assembly/donations/${donationId}`)),
    verifications: (params) =>
      jsonOk<PageResponse<AdminAssemblyVerification>>(
        http.get('admin/assembly/verifications', { searchParams: cleanParams(params) }),
      ),
    verificationPhoto: (verificationId, kind) =>
      blobOk(http.get(`admin/assembly/verifications/${verificationId}/photos/${kind}`)),
    approveVerification: (verificationId) =>
      jsonVoid(http.post(`admin/assembly/verifications/${verificationId}/approve`)),
    rejectVerification: (verificationId, reason) =>
      jsonVoid(
        http.post(`admin/assembly/verifications/${verificationId}/reject`, { json: { reason } }),
      ),
    taxiPots: (params) =>
      jsonOk<PageResponse<AdminAssemblyTaxiPot>>(
        http.get('admin/assembly/taxi-pots', { searchParams: cleanParams(params) }),
      ),
    closeTaxiPot: (taxiPotId, reason) =>
      jsonVoid(http.post(`admin/assembly/taxi-pots/${taxiPotId}/close`, { json: { reason } })),
  };
}
