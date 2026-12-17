import { z } from 'zod';
import { isClubCategory, isCollege } from '@duing/types';

// 운영 CSP 의 script-src 에 'unsafe-eval' 이 없다. index.ts 의 같은 설정은 이 모듈(index 가 import 하는 하위 모듈)보다
// 늦게 돌므로, 이 모듈이 객체 스키마를 만들기 전에 여기서도 JIT 를 끈다(test/zod-no-eval.test.ts).
z.config({ jitless: true });

/**
 * 동아리 등록 신청 요건 — 백엔드 ClubRegistrationRequirementPolicy 상수의 사본이다. 바꾸면 함께 바꾼다.
 * 서버가 최종 판정하고, 이 값은 화면 안내·즉시 검사용이다(선례 apps/web/app/_components/imageUploadPolicy.ts).
 * DIVISIONS 는 apps/web/app/clubs/_lib/clubs.ts 의 DIVISIONS·정책 클래스 DIVISIONS 와 같다.
 */
export const CLUB_REGISTRATION_REQUIREMENTS = {
  CENTRAL_MIN_MEMBERS: 25,
  MAX_ROSTER_SIZE: 300,
  COLLEGE_MIN_MEMBERS: 1,
  COLLEGE_MAX_MEMBER_COUNT: 999,
  NAME_MAX: 100,
  TAGLINE_MAX: 20,
  DESCRIPTION_MAX: 1500,
  BYLAWS_MAX: 20000,
  DEPARTMENT_MAX: 50,
  MEMBER_NAME_MAX: 50,
  MEMBER_DEPARTMENT_MAX: 50,
  ADVISOR_NAME_MAX: 50,
  ADVISOR_DEPARTMENT_MAX: 100,
  DIVISIONS: ['문화예술', '사회', '스포츠레저', '전시창작', '종교', '학술'],
} as const;

const STUDENT_ID_PATTERN = /^\d{8}$/;
// 가입 화면과 같은 휴대전화 규칙(백엔드 IssuePhoneVerificationRequest @Pattern).
const PHONE_PATTERN = /^010-\d{4}-\d{4}$/;
// 총동연 '명단 복사'를 스프레드시트에 붙일 때 수식으로 실행되지 않게 — 정책 클래스와 같은 규칙.
const SPREADSHEET_FORMULA_START = /^[=+\-@]/;
const TAB_OR_LINE_BREAK = /[\t\r\n]/;
const MEMBER_COUNT_PATTERN = /^\d+$/;
// 이름·한 줄 소개는 한 줄 값 — 정책 클래스 rejectControlCharacters(Character.isISOControl = 유니코드 Cc)와 같은 판정.
const CONTROL_CHARACTER = /\p{Cc}/u;

const memberRowSchema = z.object({
  /** 화면 안의 행 식별자 — 임원 선택이 가리키는 값. 서버로 보내지 않는다. */
  rowKey: z.string(),
  name: z.string(),
  studentId: z.string(),
  department: z.string(),
  phone: z.string(),
});

const clubRegistrationFormShape = z.object({
  name: z.string(),
  category: z.string(),
  /** null = 아직 고르지 않음. */
  centralClub: z.boolean().nullable(),
  division: z.string(),
  college: z.string(),
  department: z.string(),
  tagline: z.string(),
  description: z.string(),
  logoUrl: z.string(),
  /** 단과대 회원 수 입력칸의 글 — 숫자 판정은 아래 검사가 한다. */
  memberCount: z.string(),
  /** 1행은 신청자 본인(회장). */
  members: z.array(memberRowSchema),
  viceLeaderRowKey: z.string(),
  treasurerRowKey: z.string(),
  advisorName: z.string(),
  advisorDepartment: z.string(),
  advisorConsentConfirmed: z.boolean(),
  bylawsText: z.string(),
  bylawsCoversMembership: z.boolean(),
  bylawsCoversOfficers: z.boolean(),
  bylawsCoversFinance: z.boolean(),
  privacyConsent: z.boolean(),
  provisionConsent: z.boolean(),
  noticeConsent: z.boolean(),
  sensitiveConsent: z.boolean(),
});

export type ClubRegistrationMemberRow = z.infer<typeof memberRowSchema>;
export type ClubRegistrationFormValues = z.infer<typeof clubRegistrationFormShape>;

/** 종교 동아리 명단은 종교를 드러내는 민감정보로 볼 수 있어 다른 동의와 따로 받는다(개인정보 보호법 제23조). */
export function isReligionRegistration(values: Pick<ClubRegistrationFormValues, 'centralClub' | 'category' | 'division'>): boolean {
  return values.centralClub === true && (values.division.trim() === '종교' || values.category === 'RELIGION');
}

type AddIssue = (path: Array<string | number>, message: string) => void;

/** 비었거나 max 를 넘으면 message — 정책 클래스 requireText 와 같은 단위(빈칸·초과가 한 문장). */
function lengthIssue(value: string, max: number, message: string): string | null {
  const trimmed = value.trim();
  return trimmed.length === 0 || trimmed.length > max ? message : null;
}

/** 명단 이름·학과 — 정책 클래스 requireRosterText 와 같은 규칙·같은 문장. 탭·줄바꿈은 앞뒤 공백을 떼기 전 값에서 본다. */
function rosterTextIssue(value: string, max: number, rowNumber: number, subjectWithTopic: '이름은' | '학과는'): string | null {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > max) {
    return `명단 ${rowNumber}번째 행의 ${subjectWithTopic} 1~${max}자여야 합니다.`;
  }
  if (TAB_OR_LINE_BREAK.test(value) || SPREADSHEET_FORMULA_START.test(trimmed)) {
    return `명단 ${rowNumber}번째 행의 ${subjectWithTopic} = + - @ 로 시작하거나 탭·줄바꿈을 포함할 수 없습니다.`;
  }
  return null;
}

function report(addIssue: AddIssue, path: Array<string | number>, message: string | null) {
  if (message !== null) addIssue(path, message);
}

function isDivision(value: string): boolean {
  return CLUB_REGISTRATION_REQUIREMENTS.DIVISIONS.some((division) => division === value);
}

// 행 번호는 1부터 센다(스펙 §5). 메시지에는 행 번호와 항목 이름만 넣고 값은 넣지 않는다.
function checkRoster(values: ClubRegistrationFormValues, addIssue: AddIssue) {
  const requirements = CLUB_REGISTRATION_REQUIREMENTS;
  const memberCount = values.members.length;
  if (memberCount < requirements.CENTRAL_MIN_MEMBERS) {
    addIssue(['members'], `중앙동아리 명단은 ${requirements.CENTRAL_MIN_MEMBERS}명 이상이어야 합니다.`);
  }
  if (memberCount > requirements.MAX_ROSTER_SIZE) {
    addIssue(['members'], `명단은 ${requirements.MAX_ROSTER_SIZE}명 이하여야 합니다.`);
  }
  const rowIndexesByStudentId = new Map<string, number[]>();
  values.members.forEach((member, rowIndex) => {
    const rowNumber = rowIndex + 1;
    report(addIssue, ['members', rowIndex, 'name'], rosterTextIssue(member.name, requirements.MEMBER_NAME_MAX, rowNumber, '이름은'));
    const studentId = member.studentId.trim();
    if (STUDENT_ID_PATTERN.test(studentId)) {
      rowIndexesByStudentId.set(studentId, [...(rowIndexesByStudentId.get(studentId) ?? []), rowIndex]);
    } else {
      addIssue(['members', rowIndex, 'studentId'], `명단 ${rowNumber}번째 행의 학번 형식이 올바르지 않습니다.`);
    }
    report(
      addIssue,
      ['members', rowIndex, 'department'],
      rosterTextIssue(member.department, requirements.MEMBER_DEPARTMENT_MAX, rowNumber, '학과는'),
    );
    if (!PHONE_PATTERN.test(member.phone.trim())) {
      addIssue(['members', rowIndex, 'phone'], `명단 ${rowNumber}번째 행의 전화번호 형식이 올바르지 않습니다.`);
    }
  });
  // 프론트 전용 — 서버는 뒤 행 하나만 알리지만 화면은 겹치는 두 행 모두 표시한다.
  rowIndexesByStudentId.forEach((rowIndexes) => {
    if (rowIndexes.length < 2) return;
    rowIndexes.forEach((rowIndex) => {
      addIssue(['members', rowIndex, 'studentId'], `명단 ${rowIndex + 1}번째 행의 학번이 다른 행과 겹칩니다.`);
    });
  });
}

// 프론트 전용 — 서버의 '…지정은 정확히 1명' 을 화면은 선택칸마다 알린다(1행 회장은 화면이 고정한다).
function checkOfficers(values: ClubRegistrationFormValues, addIssue: AddIssue) {
  const rowIndexOf = (rowKey: string) =>
    rowKey === '' ? -1 : values.members.findIndex((member) => member.rowKey === rowKey);
  const leaderOverlap = '회장은 부회장·총무를 겸할 수 없습니다.';
  const viceLeaderIndex = rowIndexOf(values.viceLeaderRowKey);
  const treasurerIndex = rowIndexOf(values.treasurerRowKey);
  if (viceLeaderIndex < 0) addIssue(['viceLeaderRowKey'], '부회장을 골라 주세요.');
  else if (viceLeaderIndex === 0) addIssue(['viceLeaderRowKey'], leaderOverlap);
  if (treasurerIndex < 0) addIssue(['treasurerRowKey'], '총무를 골라 주세요.');
  else if (treasurerIndex === 0) addIssue(['treasurerRowKey'], leaderOverlap);
  else if (treasurerIndex === viceLeaderIndex) addIssue(['treasurerRowKey'], '부회장과 총무는 다른 사람이어야 합니다.');
}

function checkAdvisor(values: ClubRegistrationFormValues, addIssue: AddIssue, required: boolean) {
  const requirements = CLUB_REGISTRATION_REQUIREMENTS;
  const hasAnyAdvisorInput = values.advisorName.trim() !== '' || values.advisorDepartment.trim() !== '';
  if (!required && !hasAnyAdvisorInput) return;
  report(addIssue, ['advisorName'], lengthIssue(values.advisorName, requirements.ADVISOR_NAME_MAX, '지도교수 이름은 1~50자여야 합니다.'));
  report(
    addIssue,
    ['advisorDepartment'],
    lengthIssue(values.advisorDepartment, requirements.ADVISOR_DEPARTMENT_MAX, '지도교수 소속은 1~100자여야 합니다.'),
  );
  if (!values.advisorConsentConfirmed) addIssue(['advisorConsentConfirmed'], '지도교수에게 승낙을 받았는지 확인해 주세요.');
}

// 회칙 검사는 이 함수 하나에 모은다 — PDF 회칙(스펙 §11)을 더할 때 '텍스트 또는 파일' 로 바꿀 자리.
function checkBylaws(values: ClubRegistrationFormValues, addIssue: AddIssue, required: boolean) {
  const bylawsLength = values.bylawsText.trim().length;
  if (bylawsLength > CLUB_REGISTRATION_REQUIREMENTS.BYLAWS_MAX) addIssue(['bylawsText'], '회칙은 20,000자 이하여야 합니다.');
  if (!required) return;
  if (bylawsLength === 0) addIssue(['bylawsText'], '중앙동아리는 회칙을 입력해야 합니다.');
  // 프론트 전용 — 서버는 3항목을 한 문장으로 알리지만 화면은 체크박스마다 붙인다.
  if (!values.bylawsCoversMembership) {
    addIssue(['bylawsCoversMembership'], '회칙에 회원의 자격 및 의무가 들어 있는지 확인해 주세요.');
  }
  if (!values.bylawsCoversOfficers) {
    addIssue(['bylawsCoversOfficers'], '회칙에 임원의 구성 및 역할이 들어 있는지 확인해 주세요.');
  }
  if (!values.bylawsCoversFinance) {
    addIssue(['bylawsCoversFinance'], '회칙에 동아리 재정 및 회계 관리가 들어 있는지 확인해 주세요.');
  }
}

function checkCollegeMemberCount(values: ClubRegistrationFormValues, addIssue: AddIssue) {
  const requirements = CLUB_REGISTRATION_REQUIREMENTS;
  const memberCountText = values.memberCount.trim();
  const memberCount = Number(memberCountText);
  if (
    !MEMBER_COUNT_PATTERN.test(memberCountText) ||
    memberCount < requirements.COLLEGE_MIN_MEMBERS ||
    memberCount > requirements.COLLEGE_MAX_MEMBER_COUNT
  ) {
    addIssue(['memberCount'], '회원 수는 1~999명이어야 합니다.');
  }
}

export const clubRegistrationFormSchema = clubRegistrationFormShape.superRefine((values, ctx) => {
  const requirements = CLUB_REGISTRATION_REQUIREMENTS;
  const addIssue: AddIssue = (path, message) => ctx.addIssue({ code: z.ZodIssueCode.custom, path, message });

  const trimmedName = values.name.trim();
  if (trimmedName.length === 0) addIssue(['name'], '동아리 이름을 입력해 주세요.');
  else if (trimmedName.length > requirements.NAME_MAX) addIssue(['name'], '동아리 이름은 100자 이하여야 합니다.');
  else if (CONTROL_CHARACTER.test(trimmedName)) addIssue(['name'], '동아리 이름에 줄바꿈이나 제어 문자를 넣을 수 없습니다.');
  if (!isClubCategory(values.category)) addIssue(['category'], '카테고리를 선택해 주세요.');
  const taglineLengthIssue = lengthIssue(values.tagline, requirements.TAGLINE_MAX, '한 줄 소개는 1~20자여야 합니다.');
  report(addIssue, ['tagline'], taglineLengthIssue);
  if (taglineLengthIssue === null && CONTROL_CHARACTER.test(values.tagline.trim())) {
    addIssue(['tagline'], '한 줄 소개에 줄바꿈이나 제어 문자를 넣을 수 없습니다.');
  }
  report(addIssue, ['description'], lengthIssue(values.description, requirements.DESCRIPTION_MAX, '활동 소개는 1~1,500자여야 합니다.'));
  if (!values.privacyConsent) addIssue(['privacyConsent'], '개인정보 수집·이용에 동의해야 합니다.');
  if (!values.provisionConsent) addIssue(['provisionConsent'], '개인정보 제3자 제공에 동의해야 합니다.');
  if (!values.noticeConsent) {
    addIssue(['noticeConsent'], '정보를 적은 분들에게 제출 사실과 목적을 미리 알렸는지 확인해 주세요.');
  }

  if (values.centralClub === null) {
    // 프론트 전용 — 서버 요청은 boolean 이라 '고르지 않음'이 없다.
    addIssue(['centralClub'], '중앙동아리인지 단과대 동아리인지 골라 주세요.');
    return;
  }
  if (values.centralClub) {
    if (!isDivision(values.division.trim())) addIssue(['division'], '중앙동아리는 분과를 선택해야 합니다.');
    if (isReligionRegistration(values) && !values.sensitiveConsent) {
      addIssue(['sensitiveConsent'], '종교 동아리는 민감정보(종교) 처리에 명단의 모든 분에게 따로 동의를 받아야 합니다.');
    }
    checkRoster(values, addIssue);
    checkOfficers(values, addIssue);
    checkAdvisor(values, addIssue, true);
    checkBylaws(values, addIssue, true);
    return;
  }
  if (!isCollege(values.college)) addIssue(['college'], '단과대 동아리는 소속 단과대학을 선택해야 합니다.');
  if (values.department.trim().length > requirements.DEPARTMENT_MAX) addIssue(['department'], '학과는 50자 이하여야 합니다.');
  checkCollegeMemberCount(values, addIssue);
  checkAdvisor(values, addIssue, false);
  checkBylaws(values, addIssue, false);
});
