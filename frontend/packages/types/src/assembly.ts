import type { KstWallClockString } from './datetime';

// 학생총회 — 비로그인 공개 화면 계약. 시각은 모두 오프셋 없는 KST 벽시계 문자열이고, null 은 관리자 미입력(화면은 '공지 예정')이다.

export type AssemblyInfo = {
  slogan: string | null;
  message: string | null;
  startsAt: KstWallClockString | null;
  entryStartsAt: KstWallClockString | null;
  place: string | null;
  eligibility: string | null;
  agenda: string[];
  entryGuide: string | null;
};

export type AssemblyQuorum = {
  current: number;
  target: number | null;
  updatedAt: KstWallClockString | null;
};

export type AssemblySponsorship = {
  title: string | null;
  body: string | null;
  currentAmount: number;
  targetAmount: number | null;
  sponsorCount: number | null;
  updatedAt: KstWallClockString | null;
};

/** 선결제 — 매장에 미리 결제해 둔 물품. */
export type AssemblyPrepaid = {
  id: number;
  store: string;
  item: string;
  totalQuantity: number;
  remainingQuantity: number;
  usageGuide: string | null;
  updatedAt: KstWallClockString;
};

export type AssemblyDonationCategory = 'DRINK' | 'SNACK' | 'WARM' | 'GOODS' | 'MONEY' | 'ETC';

/** NEEDS_CHECK = 운영자가 진행 여부를 아직 확인하지 못했다. */
export type AssemblyDonationStatus = 'NEEDS_CHECK' | 'PLANNED' | 'ONGOING' | 'SOLD_OUT' | 'ENDED';

/** 운영자가 에브리타임 게시글을 보고 옮겨 적은 후원 한 건. 모든 글은 순수 텍스트다. */
export type AssemblyDonation = {
  id: number;
  title: string;
  donor: string | null;
  categories: AssemblyDonationCategory[];
  content: string;
  /** 후원 일시·모금 기간 — 원문이 시각으로 떨어지지 않는 경우가 많아 글이다. */
  period: string | null;
  pickupPlace: string | null;
  pickupTime: string | null;
  pickupMethod: string | null;
  caution: string | null;
  story: string | null;
  status: AssemblyDonationStatus;
  sourceUrl: string | null;
  inquiryUrl: string | null;
  updatedAt: KstWallClockString;
};

/** 공지·FAQ 공용 글. body 는 순수 텍스트다(HTML 로 그리지 않는다). */
export type AssemblyPost = {
  id: number;
  title: string;
  body: string;
  createdAt: KstWallClockString;
  updatedAt: KstWallClockString;
};

export type AssemblyPublic = {
  info: AssemblyInfo;
  quorum: AssemblyQuorum;
  sponsorship: AssemblySponsorship;
  prepaids: AssemblyPrepaid[];
  notices: AssemblyPost[];
  faqs: AssemblyPost[];
  donations: AssemblyDonation[];
};

export type AssemblyVerificationStatus = 'PENDING' | 'APPROVED' | 'REJECTED';

/** 재학생 인증 — 방향마다 따로 받는다. 신청하지 않은 방향은 목록에 없다. */
export type AssemblyVerification = {
  direction: AssemblyRideDirection;
  status: AssemblyVerificationStatus;
  maskedName: string | null;
  rejectReason: string | null;
};

/** 복구 코드는 이 응답에서 한 번만 내려온다. */
export type SubmitAssemblyVerificationResult = {
  status: 'PENDING';
  recoveryCode: string;
};

export type RecoverAssemblyVerificationPayload = {
  studentId: string;
  recoveryCode: string;
};

export type TaxiPotSort = 'OLDEST' | 'LATEST';

/** 탄 방향 — 학교로 온 길만 총회 현장 사진을 낸다. */
export type AssemblyRideDirection = 'TO_SCHOOL' | 'TO_HOME';
/** BUS 는 고속·시외버스. */
export type AssemblyTransport = 'TAXI' | 'TRAIN' | 'BUS';

export type TaxiPot = {
  id: number;
  origin: string;
  destination: string;
  direction: AssemblyRideDirection;
  transport: AssemblyTransport;
  /** 탄 시각. */
  departAt: KstWallClockString;
  /** 재학생이 적은 교통비(원). 이 칸이 생기기 전에 올라온 글은 null. */
  fare: number | null;
  note: string | null;
  status: 'OPEN' | 'MATCHED';
  currentMembers: number;
  maxMembers: number;
  createdAt: KstWallClockString;
};

/** 두 사람에게만 내려오는 택시팟 — 올린 재학생(CREATOR)과 후원하는 졸업생(SPONSOR). */
export type MyTaxiPot = TaxiPot & {
  role: 'CREATOR' | 'SPONSOR';
  openChatUrl: string | null;
  sponsorName: string | null;
};

/** 후원 의사를 밝힌 졸업생 수(하루 안)와 이 브라우저도 밝혔는지 — 매칭과는 무관하다. */
export type AssemblySponsorIntent = {
  count: number;
  mine: boolean;
};

export type SponsorTaxiPotPayload = {
  name: string;
  contact: string;
};

export type CreateTaxiPotPayload = {
  direction: AssemblyRideDirection;
  origin: string;
  destination: string;
  departAt: KstWallClockString;
  fare: number;
  openChatUrl: string;
  note: string | null;
};
