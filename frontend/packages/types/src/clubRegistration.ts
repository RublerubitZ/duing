import type { ClubCategory, ClubStatus } from './club';
import type { IsoInstantString } from './datetime';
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
  /** 신청자 본인 정보의 총동연·학교 제공 동의(개인정보 보호법 제17조) — 수집·이용 동의와 따로 받는다. */
  provisionConsent: boolean;
  noticeConsent: boolean;
  /** 종교 동아리(분과·카테고리)만 필수 — 민감정보(종교) 별도 동의. 다른 신청은 false. */
  sensitiveConsent: boolean;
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

/**
 * 총동연 신청 자료의 요건 점검 한 줄 — 서버 정책 클래스(ClubRegistrationRequirementPolicy)가 낸다.
 * PURGED = 파기돼 판단 불가, UNAVAILABLE = 복호화 실패로 판단 불가(중앙 OFFICERS·ADVISOR), NOT_REQUIRED = 단과대의 선택 항목.
 */
export type ClubRegistrationRequirementCheck = {
  key: 'MEMBERS' | 'OFFICERS' | 'ADVISOR' | 'BYLAWS';
  result: 'MET' | 'NOT_MET' | 'PURGED' | 'UNAVAILABLE' | 'NOT_REQUIRED';
};

/**
 * GET /admin/clubs/{clubId}/registration — 총동연 동아리 상세의 '신청 자료'. 학생 신청이 아니면 200 + null, 동아리가 없거나 삭제됐으면 404.
 * members·advisor 는 복호화 실패(detailsUnavailable)·파기(purged) 뒤 null. centralClub·minMembersRequired 는 제출 당시 값이다.
 */
export type AdminClubRegistration = {
  registrationId: number;
  clubId: number;
  /** 신청자가 탈퇴하면 null — 화면은 '탈퇴한 회원'으로 그린다. */
  requester: { id: number; name: string; studentId: string } | null;
  centralClub: boolean;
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
  /** 제출 때 받은 종교 명단 별도 동의. BE 미배포 전환기에 없을 수 있어 옵셔널이다 — 없으면 화면이 동의 표시·경고를 생략한다. */
  sensitiveConsent?: boolean;
  requirementChecks: ClubRegistrationRequirementCheck[];
  consentedAt: IsoInstantString;
  reviewedAt: IsoInstantString | null;
  purgedAt: IsoInstantString | null;
  /** 파기 예정 실행 시각(처리일 + 45일 뒤 첫 04:45 KST). 처리 전·파기 뒤 null. */
  purgeScheduledAt: IsoInstantString | null;
};
