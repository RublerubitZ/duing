import type {
  AssemblyDonation,
  AssemblyDonationStatus,
  AssemblyRideDirection,
  AssemblyTransport,
} from './assembly';
import type { KstWallClockString } from './datetime';

// 학생총회 관리자(총동연) — GET /admin/assembly 와 하위 처리 API. 공개 화면 타입은 assembly.ts 가 따로 갖는다.

export type AdminAssemblyInfo = {
  slogan: string | null;
  message: string | null;
  startsAt: KstWallClockString | null;
  entryStartsAt: KstWallClockString | null;
  place: string | null;
  eligibility: string | null;
  agenda: string[];
  entryGuide: string | null;
};

/** 전체 교체 — 빈 값은 null 로 보낸다. */
export type UpdateAdminAssemblyInfoPayload = AdminAssemblyInfo;

export type AdminAssemblyQuorum = {
  current: number;
  target: number | null;
  updatedAt: KstWallClockString | null;
};

/** expected* 는 화면이 보고 있던 값 — 서버의 지금 값과 다르면 409. */
export type UpdateAdminAssemblyQuorumPayload = {
  current: number;
  target: number | null;
  expectedCurrent: number;
  expectedTarget: number | null;
};

export type AdminAssemblyQuorumHistory = {
  id: number;
  current: number;
  target: number | null;
  changedByName: string | null;
  changedAt: KstWallClockString;
};

export type AdminAssemblySponsorship = {
  title: string | null;
  body: string | null;
  currentAmount: number;
  targetAmount: number | null;
  sponsorCount: number | null;
  updatedAt: KstWallClockString | null;
};

export type UpdateAdminAssemblySponsorshipPayload = Omit<AdminAssemblySponsorship, 'updatedAt'>;

export type AdminAssemblyPrepaid = {
  id: number;
  store: string;
  item: string;
  totalQuantity: number;
  remainingQuantity: number;
  usageGuide: string | null;
  visible: boolean;
  updatedAt: KstWallClockString;
};

export type SaveAdminAssemblyPrepaidPayload = Omit<AdminAssemblyPrepaid, 'id' | 'updatedAt'>;

export type AdminAssemblyDonation = AssemblyDonation & {
  /** 관리자만 본다. 비어 있으면 응답에 없다. */
  adminMemo?: string;
  visible: boolean;
};

/** 전체 교체 — 빈 값은 null 로 보낸다. */
export type SaveAdminAssemblyDonationPayload = Omit<
  AdminAssemblyDonation,
  'id' | 'updatedAt' | 'adminMemo'
> & { adminMemo: string | null };

export type ChangeAdminAssemblyDonationStatusPayload = {
  donationId: number;
  status: AssemblyDonationStatus;
};

export type AdminAssemblyPostType = 'NOTICE' | 'FAQ';

export type AdminAssemblyPost = {
  id: number;
  title: string;
  body: string;
  visible: boolean;
  createdAt: KstWallClockString;
  updatedAt: KstWallClockString;
};

export type UpdateAdminAssemblyPostPayload = Pick<AdminAssemblyPost, 'title' | 'body' | 'visible'>;

export type CreateAdminAssemblyPostPayload = UpdateAdminAssemblyPostPayload & {
  type: AdminAssemblyPostType;
};

export type AdminAssembly = {
  info: AdminAssemblyInfo;
  quorum: AdminAssemblyQuorum;
  /** 최신 50건. */
  quorumHistory: AdminAssemblyQuorumHistory[];
  sponsorship: AdminAssemblySponsorship;
  prepaids: AdminAssemblyPrepaid[];
  notices: AdminAssemblyPost[];
  faqs: AdminAssemblyPost[];
  donations: AdminAssemblyDonation[];
};

export type AdminAssemblyVerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

export type AdminAssemblyVerification = {
  id: number;
  name: string;
  studentId: string;
  direction: AssemblyRideDirection;
  transport: AssemblyTransport;
  status: AdminAssemblyVerificationStatus;
  rejectReason: string | null;
  /** 승인·거절하면 사진이 바로 지워져 false 가 된다. */
  hasPhoto: boolean;
  createdAt: KstWallClockString;
  reviewedAt: KstWallClockString | null;
  reviewedByName: string | null;
};

export type AdminAssemblyPhotoKind = 'STUDENT_CARD' | 'RECEIPT' | 'VENUE';

export type AdminAssemblyVerificationListParams = {
  status?: AdminAssemblyVerificationStatus;
  page: number;
  size: number;
};

export type AdminAssemblyTaxiPotStatus = 'OPEN' | 'MATCHED' | 'CANCELLED' | 'CLOSED';

export type AdminAssemblyTaxiPotMember = {
  name: string;
  /** 후원 졸업생은 학생증 인증을 하지 않아 null. */
  studentId: string | null;
  /** 후원 졸업생만 있다. */
  contact: string | null;
  role: 'CREATOR' | 'SPONSOR';
  /** 지금 자리를 차지하는지. 후원 취소뿐 아니라 글 취소·종료 때도 false 가 된다. */
  active: boolean;
};

export type AdminAssemblyTaxiPot = {
  id: number;
  origin: string;
  destination: string;
  direction: AssemblyRideDirection;
  transport: AssemblyTransport;
  departAt: KstWallClockString;
  fare: number | null;
  note: string | null;
  status: AdminAssemblyTaxiPotStatus;
  currentMembers: number;
  openChatUrl: string | null;
  /** 관리자가 강제 종료할 때 적은 사유. */
  closeReason: string | null;
  createdAt: KstWallClockString;
  members: AdminAssemblyTaxiPotMember[];
};

export type AdminAssemblyTaxiPotListParams = {
  status?: AdminAssemblyTaxiPotStatus;
  page: number;
  size: number;
};
