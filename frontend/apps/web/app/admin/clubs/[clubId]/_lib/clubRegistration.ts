import { formatDateKst, formatDateTimeKst } from '@duing/hooks';
import type {
  AdminClubRegistration,
  ClubRegistrationMemberInput,
  ClubRegistrationOfficerRole,
  ClubRegistrationRequirementCheck,
  ClubStatus,
} from '@duing/types';

/**
 * 요건 점검 행의 왼쪽 글 — 요건과 신청 값을 함께 적는다(시안: '회원 25명 이상 · 26명'). 키는 서버 정책 클래스와 같다.
 * 단과대는 회장(신청자)만 받으므로(결정 D2) 임원 요건을 그렇게 적는다.
 */
export function requirementLabel(
  key: ClubRegistrationRequirementCheck['key'],
  registration: Pick<AdminClubRegistration, 'centralClub' | 'memberCount' | 'minMembersRequired'>,
): string {
  const labels: Record<ClubRegistrationRequirementCheck['key'], string> = {
    MEMBERS: `회원 ${registration.minMembersRequired}명 이상 · ${registration.memberCount}명`,
    OFFICERS: registration.centralClub ? '회장 · 부회장 · 총무 각 1명' : '회장(신청자)',
    ADVISOR: '지도교수 승낙',
    BYLAWS: '회칙 필수 3항목',
  };
  return labels[key];
}

export const REQUIREMENT_RESULT_LABEL: Record<ClubRegistrationRequirementCheck['result'], string> = {
  MET: '충족',
  NOT_MET: '미충족',
  PURGED: '파기됨',
  UNAVAILABLE: '확인 불가',
  NOT_REQUIRED: '선택',
};

// DESIGN.md 상태 배지 표 — 긍정 sage · 경고 coral · 그 밖은 회색.
// 확인 불가(복호화 실패)는 신청이 요건을 어긴 것이 아니라 읽지 못한 것이라 파기됨과 같은 중립 톤으로 둔다.
// 요건 점검 행의 바탕이 bg-graysoft 라, 선택(NOT_REQUIRED) 알약은 같은 색이 아니라 bg-line 으로 둔다(알약 모양이 사라지지 않게).
export const REQUIREMENT_RESULT_CLASS: Record<ClubRegistrationRequirementCheck['result'], string> = {
  MET: 'bg-sage/10 text-sage-deep',
  NOT_MET: 'bg-coral/10 text-coral-deep',
  PURGED: 'bg-line text-charcoal',
  UNAVAILABLE: 'bg-line text-charcoal',
  NOT_REQUIRED: 'bg-line text-charcoal-2',
};

/** 탈퇴한 신청자(서버가 requester 를 null 로 준다)의 표기. */
const WITHDRAWN_REQUESTER_LABEL = '탈퇴한 회원';

export const OFFICER_ROLE_LABEL: Record<ClubRegistrationOfficerRole, string> = {
  LEADER: '회장',
  VICE_LEADER: '부회장',
  TREASURER: '총무',
};

const OFFICER_ROLE_ORDER: ReadonlyArray<ClubRegistrationOfficerRole> = ['LEADER', 'VICE_LEADER', 'TREASURER'];

/** 회칙 3항목 체크(신청자가 '회칙에 들어 있다'고 표시한 것) — 서버는 단과대도 체크 결과를 저장한다. */
export const BYLAWS_CHECK_LABELS = [
  { field: 'bylawsCoversMembership', label: '회원의 자격 및 의무' },
  { field: 'bylawsCoversOfficers', label: '임원의 구성 및 역할' },
  { field: 'bylawsCoversFinance', label: '동아리 재정 및 회계 관리' },
] as const;

/** 회칙 본문이 이보다 길면 앞부분만 보인다('전체 보기'로 편다) — 명단이 화면 아래로 멀리 밀리지 않게. */
export const BYLAWS_FOLD_THRESHOLD = 600;

/** 명단 표 머리글이자 '명단 복사' 첫 줄. */
export const ROSTER_COLUMNS = ['번호', '이름', '학번', '학과', '전화번호', '임원'] as const;

/**
 * '명단 복사' — 탭 구분이라 스프레드시트에 붙이면 칸이 나뉜다(기존 ' / ' 복사는 문서용).
 * 이름·학과의 탭·줄바꿈·수식 시작 문자(= + - @)는 서버가 제출 때 거절한다(스펙 §5) — 여기서 다시 고치지 않는다.
 */
export function rosterClipboardText(members: ReadonlyArray<ClubRegistrationMemberInput>): string {
  const rows = members.map((member, index) => [
    String(index + 1),
    member.name,
    member.studentId,
    member.department,
    member.phone,
    member.officerRole ? OFFICER_ROLE_LABEL[member.officerRole] : '',
  ]);
  return [[...ROSTER_COLUMNS], ...rows].map((cells) => cells.join('\t')).join('\n');
}

/** 신청자 표기 '이름(학번)' — 신청자가 탈퇴했으면 '탈퇴한 회원'. */
export function requesterText(registration: Pick<AdminClubRegistration, 'requester'>): string {
  const requester = registration.requester;
  return requester ? `${requester.name}(${requester.studentId})` : WITHDRAWN_REQUESTER_LABEL;
}

/**
 * 섹션 제목 줄의 한 줄 — 구분 · 신청 일시 · 신청자(시안: '중앙동아리로 신청 · 2026.12.15 14:20 · 김두잉(20261234)').
 * 신청 일시는 동의 시각이다 — 응답에 제출 시각이 따로 없고, 동의는 제출과 함께 찍힌다.
 */
export function registrationHeadlineText(
  registration: Pick<AdminClubRegistration, 'centralClub' | 'consentedAt' | 'requester'>,
): string {
  const kind = registration.centralClub ? '중앙동아리' : '단과대 동아리';
  return `${kind}로 신청 · ${formatDateTimeKst(registration.consentedAt)} · ${requesterText(registration)}`;
}

/** 임원 칸 — 중앙은 회장·부회장·총무 3칸, 단과대는 회장(신청자) 1칸이다(결정 D2: 단과대는 회장 = 신청자만 받는다). */
export function officerCells(
  registration: Pick<AdminClubRegistration, 'centralClub' | 'members' | 'requester'>,
): ReadonlyArray<{ label: string; value: string }> {
  if (!registration.centralClub) {
    const requesterName = registration.requester ? registration.requester.name : WITHDRAWN_REQUESTER_LABEL;
    return [{ label: OFFICER_ROLE_LABEL.LEADER, value: `${requesterName}(신청자)` }];
  }
  const members = registration.members;
  return OFFICER_ROLE_ORDER.map((role) => {
    // 복호화 실패·파기 뒤에는 누가 임원이었는지 알 수 없다.
    if (members === null) return { label: OFFICER_ROLE_LABEL[role], value: '—' };
    const officer = members.find((member) => member.officerRole === role);
    return { label: OFFICER_ROLE_LABEL[role], value: officer ? officer.name : '없음' };
  });
}

/** 지도교수 칸 — 이름과, 둘째 줄의 '소속 · 승낙 확인'(시안). */
export function advisorCell(
  registration: Pick<AdminClubRegistration, 'advisor' | 'advisorConsentConfirmed' | 'centralClub' | 'detailsUnavailable' | 'purged'>,
): { name: string; note: string | null } {
  const advisor = registration.advisor;
  if (advisor === null) {
    if (registration.detailsUnavailable || registration.purged) return { name: '—', note: null };
    return { name: registration.centralClub ? '없음' : '없음(선택 항목)', note: null };
  }
  const consentText = registration.advisorConsentConfirmed ? '승낙 확인' : '승낙 확인 안 함';
  return { name: advisor.name, note: `${advisor.department} · ${consentText}` };
}

/**
 * 회칙 머리 줄의 '회칙' 뒤 글 — 글자 수와 필수 3항목 체크(시안: '2,184자 · 필수 3항목 포함 체크').
 * 3항목을 다 체크하지 않았으면 몇 개인지 사실대로 적는다(어느 항목인지는 화면이 목록으로 보인다).
 */
export function bylawsMetaText(
  registration: Pick<AdminClubRegistration, 'bylawsText' | (typeof BYLAWS_CHECK_LABELS)[number]['field']>,
): string {
  const coveredCount = BYLAWS_CHECK_LABELS.filter(({ field }) => registration[field]).length;
  const coveredText =
    coveredCount === BYLAWS_CHECK_LABELS.length ? '필수 3항목 포함 체크' : `필수 3항목 중 ${coveredCount}개 포함 체크`;
  return registration.bylawsText === null
    ? coveredText
    : `${registration.bylawsText.length.toLocaleString('ko-KR')}자 · ${coveredText}`;
}

/**
 * 승인·반려 뒤 접힌 섹션의 요약 줄(스펙 §8-3, 시안: '2026.12.15 승인 · 명단은 2027.01.30 파기 예정').
 * 날짜는 KST 공통 포맷(YYYY.MM.DD). 처리 결과는 동아리 상태로 안다 — 거절 상태가 아니면 승인이다(운영 중단은 승인 뒤의 상태).
 * 단과대는 명단을 받지 않아 암호문에 든 것이 지도교수뿐이다.
 */
export function registrationSummaryText(
  registration: Pick<
    AdminClubRegistration,
    'advisor' | 'centralClub' | 'detailsUnavailable' | 'purged' | 'memberCount' | 'reviewedAt' | 'purgeScheduledAt'
  >,
  clubStatus: ClubStatus,
): string {
  if (registration.purged) {
    const purgedTarget = registration.centralClub ? '명단·지도교수 정보' : '지도교수 정보';
    const processedText = registration.reviewedAt ? ` · ${formatDateKst(registration.reviewedAt)} 처리` : '';
    return `보관 기간이 지나 ${purgedTarget}를 파기했습니다 (회원 ${registration.memberCount}명${processedText})`;
  }
  const parts: string[] = [];
  if (registration.reviewedAt) {
    parts.push(`${formatDateKst(registration.reviewedAt)} ${clubStatus === 'REJECTED' ? '거절' : '승인'}`);
  }
  // 단과대가 지도교수(선택 항목)를 내지 않았으면 파기할 것이 없다 — 파기 예정을 적지 않는다.
  // 읽지 못한 경우(detailsUnavailable)는 냈는지 알 수 없어 그대로 적는다. 파기 뒤에는 구분할 수 없다(알려진 한계 6).
  const hasNothingToPurge =
    !registration.centralClub && registration.advisor === null && !registration.detailsUnavailable;
  if (registration.purgeScheduledAt && !hasNothingToPurge) {
    const keptTarget = registration.centralClub ? '명단은' : '지도교수 정보는';
    parts.push(`${keptTarget} ${formatDateKst(registration.purgeScheduledAt)} 파기 예정`);
  }
  return parts.length > 0 ? parts.join(' · ') : '신청 자료';
}
