import { clubRegistrationFormSchema, isReligionRegistration } from '@duing/schemas';
import { isClubCategory, isCollege } from '@duing/types';
import { formatPhone } from '@/app/_components/PhoneInput';
import type { ClubRegistrationFormValues, ClubRegistrationMemberRow } from '@duing/schemas';
import type { ClubRegistrationOfficerRole, SubmitClubRegistrationPayload, User } from '@duing/types';

/** 검사 결과 — 키는 zod 경로를 점으로 이은 것('name', 'members.3.studentId'), 값은 그 경로의 첫 메시지. */
export type RegistrationIssues = Readonly<Record<string, string>>;

export type ApplicantField = 'name' | 'studentId' | 'department' | 'phone';

/** 폼 갱신 — 지금 값을 보고 바꾸는 갱신(명단 행 등)은 함수로 넘겨, 콜백이 렌더마다 지금 값에 묶이지 않게 한다. */
export type RegistrationPatch =
  | Partial<ClubRegistrationFormValues>
  | ((current: ClubRegistrationFormValues) => Partial<ClubRegistrationFormValues>);

export const NAME_TAKEN_MESSAGE = '이미 두잉에 있거나 심사 중인 동아리 이름이에요';

let rowKeySequence = 0;

export function applyRegistrationPatch(
  current: ClubRegistrationFormValues,
  patch: RegistrationPatch,
): ClubRegistrationFormValues {
  const patched = { ...current, ...(typeof patch === 'function' ? patch(current) : patch) };
  const next = { ...patched, sensitiveConsent: isReligionRegistration(patched) && patched.sensitiveConsent };
  // 단과대와 그 밖(고르기 전·중앙)은 동의 안내가 다르다 — 바꾸기 전 안내에 한 동의를 새 안내의 동의로 쓰지 않는다.
  return (next.centralClub === false) === (current.centralClub === false)
    ? next
    : { ...next, privacyConsent: false, provisionConsent: false, noticeConsent: false };
}

/** 명단 행 식별자 — 임원 선택이 행을 가리키는 값이라 학번을 고쳐도 선택이 따라간다. 화면 안에서만 쓰고 서버로 보내지 않는다. */
export function newRowKey(): string {
  rowKeySequence += 1;
  return `member-${rowKeySequence}`;
}

export function registrationFieldId(fieldKey: string): string {
  return `club-registration-${fieldKey.replace(/\./g, '-')}`;
}

export function registrationSectionHeadingId(sectionId: string): string {
  return `club-registration-section-${sectionId}`;
}

/** 명단 1행 = 신청자 본인(회장) — 계정 값으로 채운다. */
export function applicantRow(applicant: User): ClubRegistrationMemberRow {
  return {
    rowKey: newRowKey(),
    name: applicant.name,
    studentId: applicant.studentId,
    department: applicant.major ?? '',
    phone: formatPhone(applicant.phone),
  };
}

/**
 * 계정 정보가 바뀌면(설정에서 고치고 돌아옴) 계정 값으로 잠근 1행 칸만 새 값으로 바꾼다. 잠기지 않은 칸은 신청자가 직접 적은 값이라 둔다 —
 * 비어 있던 학과를 설정에서 채우면 그 칸도 잠기며 계정 값이 된다.
 * 바뀐 것이 없으면 받은 값을 그대로 돌려준다.
 */
export function syncApplicantRow(
  values: ClubRegistrationFormValues,
  applicant: User,
  lockedFields: ReadonlySet<ApplicantField>,
): ClubRegistrationFormValues {
  const [currentRow, ...otherRows] = values.members;
  if (currentRow === undefined) return values;
  const accountRow = applicantRow(applicant);
  const syncedRow = { ...currentRow };
  for (const field of lockedFields) syncedRow[field] = accountRow[field];
  if ([...lockedFields].every((field) => syncedRow[field] === currentRow[field])) return values;
  return { ...values, members: [syncedRow, ...otherRows] };
}

export function emptyRegistrationValues(applicant: User): ClubRegistrationFormValues {
  return {
    name: '',
    category: '',
    centralClub: null,
    division: '',
    college: '',
    department: '',
    tagline: '',
    description: '',
    logoUrl: '',
    memberCount: '',
    members: [applicantRow(applicant)],
    viceLeaderRowKey: '',
    treasurerRowKey: '',
    advisorName: '',
    advisorDepartment: '',
    advisorConsentConfirmed: false,
    bylawsText: '',
    bylawsCoversMembership: false,
    bylawsCoversOfficers: false,
    bylawsCoversFinance: false,
    privacyConsent: false,
    provisionConsent: false,
    noticeConsent: false,
    sensitiveConsent: false,
  };
}

export function collectRegistrationIssues(values: ClubRegistrationFormValues): RegistrationIssues {
  const parsed = clubRegistrationFormSchema.safeParse(values);
  if (parsed.success) return {};
  const issues: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const issueKey = issue.path.map(String).join('.');
    if (issues[issueKey] === undefined) issues[issueKey] = issue.message;
  }
  return issues;
}

/**
 * 1행 칸 잠금 — 이름·학번은 늘 잠그고, 학과·전화번호는 계정 값이 명단 규칙을 통과할 때만 잠근다.
 * 규칙은 스키마 하나를 그대로 쓴다(1행만 둔 중앙 신청서를 검사해 그 칸에 이슈가 없는지 본다) — 잠긴 칸에 고칠 수 없는 오류가 남지 않게.
 */
export function lockedApplicantFieldsOf(applicant: User): ReadonlySet<ApplicantField> {
  const probeIssues = collectRegistrationIssues({ ...emptyRegistrationValues(applicant), centralClub: true });
  const locked = new Set<ApplicantField>(['name', 'studentId']);
  if (probeIssues['members.0.department'] === undefined) locked.add('department');
  if (probeIssues['members.0.phone'] === undefined) locked.add('phone');
  return locked;
}

/** 확인한 이름(디바운스된 값)이 지금 이름과 같을 때만 중복으로 본다 — 늦게 온 옛 이름 응답이 지금 칸에 붙지 않게. */
export function isNameTaken(currentName: string, checkedName: string, available: boolean | undefined): boolean {
  return available === false && checkedName.trim() === currentName.trim();
}

function officerRoleOf(
  values: ClubRegistrationFormValues,
  member: ClubRegistrationMemberRow,
  rowIndex: number,
): ClubRegistrationOfficerRole | null {
  if (rowIndex === 0) return 'LEADER';
  if (member.rowKey === values.viceLeaderRowKey) return 'VICE_LEADER';
  if (member.rowKey === values.treasurerRowKey) return 'TREASURER';
  return null;
}

/** 검사를 통과한 값만 넘긴다 — 중앙/단과대에 따라 서버 계약 모양으로 바꾼다(종류를 바꿔도 적어 둔 값은 폼에 남아 있다). */
export function toSubmitPayload(values: ClubRegistrationFormValues): SubmitClubRegistrationPayload {
  const centralClub = values.centralClub === true;
  const advisorName = values.advisorName.trim();
  const advisorDepartment = values.advisorDepartment.trim();
  const hasAdvisor = advisorName !== '' && advisorDepartment !== '';
  const bylawsText = values.bylawsText.trim();
  const hasBylaws = bylawsText !== '';
  return {
    name: values.name.trim(),
    category: isClubCategory(values.category) ? values.category : 'OTHER',
    centralClub,
    division: centralClub ? values.division.trim() : null,
    college: !centralClub && isCollege(values.college) ? values.college : null,
    department: centralClub ? null : values.department.trim() || null,
    tagline: values.tagline.trim(),
    description: values.description.trim(),
    logoUrl: values.logoUrl === '' ? null : values.logoUrl,
    memberCount: centralClub ? null : Number(values.memberCount.trim()),
    members: centralClub
      ? values.members.map((member, rowIndex) => ({
          name: member.name.trim(),
          studentId: member.studentId.trim(),
          department: member.department.trim(),
          phone: member.phone.trim(),
          officerRole: officerRoleOf(values, member, rowIndex),
        }))
      : [],
    advisor: hasAdvisor ? { name: advisorName, department: advisorDepartment } : null,
    advisorConsentConfirmed: hasAdvisor && values.advisorConsentConfirmed,
    bylawsText: hasBylaws ? bylawsText : null,
    bylawsCoversMembership: hasBylaws && values.bylawsCoversMembership,
    bylawsCoversOfficers: hasBylaws && values.bylawsCoversOfficers,
    bylawsCoversFinance: hasBylaws && values.bylawsCoversFinance,
    privacyConsent: values.privacyConsent,
    provisionConsent: values.provisionConsent,
    noticeConsent: values.noticeConsent,
    sensitiveConsent: isReligionRegistration(values) && values.sensitiveConsent,
  };
}
