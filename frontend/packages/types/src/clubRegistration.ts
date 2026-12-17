import type { ClubCategory, ClubStatus } from './club';
import type { College } from './user';

/** 명단 행의 임원 표시 — 회장은 신청자 본인 행(서버 검사). */
export type ClubRegistrationOfficerRole = 'LEADER' | 'VICE_LEADER' | 'TREASURER';

/** 중앙동아리 명단 한 행 — 제출 본문과 상세 응답이 같은 모양을 쓴다. */
export type ClubRegistrationMemberInput = {
  name: string;
  studentId: string;
  department: string;
  phone: string;
  officerRole: ClubRegistrationOfficerRole | null;
};

export type ClubRegistrationAdvisor = {
  name: string;
  department: string;
};

/** POST /api/v1/club-registrations 본문(스펙 HTTP 계약). */
export type SubmitClubRegistrationPayload = {
  name: string;
  category: ClubCategory;
  centralClub: boolean;
  division: string | null;
  college: College | null;
  department: string | null;
  tagline: string;
  description: string;
  logoUrl: string | null;
  /** 단과대만 — 중앙은 null(서버가 명단 길이로 채운다). */
  memberCount: number | null;
  /** 중앙만 — 단과대는 []. */
  members: ClubRegistrationMemberInput[];
  advisor: ClubRegistrationAdvisor | null;
  advisorConsentConfirmed: boolean;
  bylawsText: string | null;
  bylawsCoversMembership: boolean;
  bylawsCoversOfficers: boolean;
  bylawsCoversFinance: boolean;
  privacyConsent: boolean;
  noticeConsent: boolean;
};

export type ClubRegistrationNameAvailability = {
  available: boolean;
};

/** GET /api/v1/me/club-registration — 최근 신청 1건 요약(명단 복호화 없음). 신청이 없으면 응답 data 가 null. */
export type MyClubRegistrationSummary = {
  registrationId: number;
  clubId: number;
  clubName: string;
  centralClub: boolean;
  status: ClubStatus;
  rejectionReason: string | null;
  /** Event Time(…Z). */
  submittedAt: string;
  reviewedAt: string | null;
};

/** GET /api/v1/me/club-registration/details — 같은 1건의 제출 내용. 파기·복호화 실패면 members·advisor 가 null. */
export type MyClubRegistrationDetail = MyClubRegistrationSummary & {
  category: ClubCategory;
  division: string | null;
  college: College | null;
  department: string | null;
  tagline: string | null;
  description: string | null;
  logoUrl: string | null;
  memberCount: number;
  minMembersRequired: number;
  members: ClubRegistrationMemberInput[] | null;
  advisor: ClubRegistrationAdvisor | null;
  detailsUnavailable: boolean;
  purged: boolean;
  advisorConsentConfirmed: boolean;
  bylawsText: string | null;
  bylawsCoversMembership: boolean;
  bylawsCoversOfficers: boolean;
  bylawsCoversFinance: boolean;
};
