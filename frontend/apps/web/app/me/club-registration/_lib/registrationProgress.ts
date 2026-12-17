import type { ClubRegistrationFormValues } from '@duing/schemas';
import type {
  ProgressRailGuidance,
  ProgressRailItem,
  ProgressRailItemStatus,
} from '@/components/progress/ProgressRail';
import type { RegistrationIssues } from './registrationForm';

export type RegistrationSectionId = 'basic' | 'intro' | 'review' | 'representative';

export const REGISTRATION_SECTION_IDS: ReadonlyArray<RegistrationSectionId> = ['basic', 'intro', 'review', 'representative'];

export const REGISTRATION_SECTION_TITLES: Record<RegistrationSectionId, string> = {
  basic: '기본 정보',
  intro: '동아리 소개',
  review: '심사 자료',
  representative: '대표자 확인',
};

export const REGISTRATION_STATUS_LABELS: Record<ProgressRailItemStatus, string> = {
  error: '확인 필요',
  done: '다 채움',
  next: '다음에 채울 섹션',
  todo: '아직 안 채움',
};

// 폼 필드 → 섹션. Record 라 필드를 더하면 여기 빠진 곳을 컴파일 오류가 알려 준다.
const SECTION_OF_FIELD: Record<keyof ClubRegistrationFormValues, RegistrationSectionId> = {
  name: 'basic',
  category: 'basic',
  centralClub: 'basic',
  division: 'basic',
  college: 'basic',
  department: 'basic',
  tagline: 'intro',
  description: 'intro',
  logoUrl: 'intro',
  memberCount: 'review',
  members: 'review',
  viceLeaderRowKey: 'review',
  treasurerRowKey: 'review',
  advisorName: 'review',
  advisorDepartment: 'review',
  advisorConsentConfirmed: 'review',
  bylawsText: 'review',
  bylawsCoversMembership: 'review',
  bylawsCoversOfficers: 'review',
  bylawsCoversFinance: 'review',
  privacyConsent: 'representative',
  provisionConsent: 'representative',
  noticeConsent: 'representative',
  sensitiveConsent: 'representative',
};

function isFormField(fieldKey: string): fieldKey is keyof ClubRegistrationFormValues {
  return Object.prototype.hasOwnProperty.call(SECTION_OF_FIELD, fieldKey);
}

function topLevelFieldOf(issueKey: string): string {
  return issueKey.split('.')[0] ?? issueKey;
}

export function sectionOfIssueKey(issueKey: string): RegistrationSectionId {
  const fieldKey = topLevelFieldOf(issueKey);
  return isFormField(fieldKey) ? SECTION_OF_FIELD[fieldKey] : 'basic';
}

export type RegistrationProgress = {
  items: ProgressRailItem[];
  doneCount: number;
  firstIncompleteSectionId: RegistrationSectionId | null;
  guidance: ProgressRailGuidance;
  /** 진행 막대 aria-valuetext — '4개 섹션 중 1개 완료'. */
  speech: string;
};

// 종류를 고르기 전 심사 자료 섹션에 세는 자리 — 스키마는 종류별 요건을 아직 보지 않아 이슈가 없다.
const CLUB_TYPE_PENDING_FIELD = 'clubType';

/**
 * 섹션마다 이슈가 걸린 최상위 칸 수를 센다 — 명단 여러 행의 오류는 '명단' 한 칸이다.
 * 종류(중앙/단과대)를 고르기 전에는 심사 자료에 채울 것이 아직 정해지지 않았으므로 '1개 남음'으로 센다(완료로 보이지 않게).
 */
export function computeRegistrationProgress(
  issues: RegistrationIssues,
  submitAttempted: boolean,
  clubTypeChosen: boolean,
): RegistrationProgress {
  const remainingFieldsBySection = new Map<RegistrationSectionId, Set<string>>();
  const addRemaining = (sectionId: RegistrationSectionId, fieldKey: string) => {
    const remainingFields = remainingFieldsBySection.get(sectionId) ?? new Set<string>();
    remainingFields.add(fieldKey);
    remainingFieldsBySection.set(sectionId, remainingFields);
  };
  for (const issueKey of Object.keys(issues)) {
    addRemaining(sectionOfIssueKey(issueKey), topLevelFieldOf(issueKey));
  }
  if (!clubTypeChosen) addRemaining('review', CLUB_TYPE_PENDING_FIELD);
  const firstIncompleteSectionId = REGISTRATION_SECTION_IDS.find((sectionId) => remainingFieldsBySection.has(sectionId)) ?? null;
  const items: ProgressRailItem[] = REGISTRATION_SECTION_IDS.map((sectionId) => {
    const remainingCount = remainingFieldsBySection.get(sectionId)?.size ?? 0;
    let status: ProgressRailItemStatus = 'todo';
    if (remainingCount === 0) status = 'done';
    else if (submitAttempted) status = 'error';
    else if (sectionId === firstIncompleteSectionId) status = 'next';
    return {
      id: sectionId,
      label: REGISTRATION_SECTION_TITLES[sectionId],
      status,
      trailing: remainingCount === 0 ? '완료' : `${remainingCount}개 남음`,
    };
  });
  const doneCount = items.filter((item) => item.status === 'done').length;
  const remainingSectionCount = items.length - doneCount;
  let guidance: ProgressRailGuidance = { long: '결과는 알림과 마이페이지로 알려 드려요.', short: '모두 채움', tone: 'done' };
  if (remainingSectionCount > 0 && submitAttempted) {
    guidance = {
      long: `확인이 필요한 섹션이 ${remainingSectionCount}개 있어요`,
      short: `확인할 섹션 ${remainingSectionCount}개`,
      tone: 'error',
    };
  } else if (remainingSectionCount > 0) {
    guidance = {
      // 시안 문구 — 레일에서는 제출 버튼 위 안내 줄에 온다(레일 구조는 지원서와 공용이라 그대로).
      long: '남은 항목을 채우면 보낼 수 있어요.',
      short: `${remainingSectionCount}개 섹션 남음`,
      tone: 'pending',
    };
  }
  return {
    items,
    doneCount,
    firstIncompleteSectionId,
    guidance,
    speech: `${items.length}개 섹션 중 ${doneCount}개 완료`,
  };
}
