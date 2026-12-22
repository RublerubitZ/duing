import { describe, expect, it } from 'vitest';
import type { ClubRegistrationFormValues } from '@duing/schemas';

import {
  applyRegistrationPatch,
  collectRegistrationIssues,
  emptyRegistrationValues,
  isNameTaken,
  lockedApplicantFieldsOf,
  syncApplicantRow,
  registrationFieldId,
  toSubmitPayload,
} from '@/app/me/club-registration/_lib/registrationForm';
import { APPLICANT, PASTED_ROSTER_ROWS } from './club-registration.data';

function filledCentralValues(): ClubRegistrationFormValues {
  const base = emptyRegistrationValues(APPLICANT);
  return {
    ...base,
    name: '  두잉 코딩 ',
    category: 'ACADEMIC',
    centralClub: true,
    division: '학술',
    tagline: '코드로 함께 자라요',
    description: '매주 모여 코드를 써요',
    members: [...base.members, ...PASTED_ROSTER_ROWS.map((row, index) => ({ rowKey: `row-${index + 2}`, ...row }))],
    viceLeaderRowKey: 'row-2',
    treasurerRowKey: 'row-3',
    advisorName: '이교수',
    advisorDepartment: '컴퓨터공학과',
    advisorConsentConfirmed: true,
    bylawsText: '제1조 목적',
    bylawsCoversMembership: true,
    bylawsCoversOfficers: true,
    bylawsCoversFinance: true,
    privacyConsent: true,
    provisionConsent: true,
    noticeConsent: true,
    sensitiveConsent: true,
  };
}

describe('emptyRegistrationValues', () => {
  it('1행을 신청자 계정 값으로 채우고 나머지는 비운다 — 종류는 아직 고르지 않은 상태', () => {
    const values = emptyRegistrationValues(APPLICANT);
    expect(values.centralClub).toBeNull();
    expect(values.members).toHaveLength(1);
    expect(values.members[0]).toMatchObject({
      name: '김두잉',
      studentId: '20260001',
      department: '컴퓨터공학과',
      phone: '010-1234-5678',
    });
    expect(values.privacyConsent).toBe(false);
    expect(values.noticeConsent).toBe(false);
  });

  it('계정 학과가 없으면 1행 학과를 비워 두고, 하이픈 없는 전화번호는 가입 형식으로 맞춘다', () => {
    const [applicantMember] = emptyRegistrationValues({ ...APPLICANT, major: undefined, phone: '01012345678' }).members;
    expect(applicantMember?.department).toBe('');
    expect(applicantMember?.phone).toBe('010-1234-5678');
  });

  it('행마다 다른 행 식별자를 준다', () => {
    const first = emptyRegistrationValues(APPLICANT).members[0]?.rowKey;
    const second = emptyRegistrationValues(APPLICANT).members[0]?.rowKey;
    expect(first).not.toBe(second);
  });
});

describe('applyRegistrationPatch', () => {
  it('객체는 그대로 합치고, 함수는 지금 값을 받아 만든 조각을 합친다', () => {
    const base = emptyRegistrationValues(APPLICANT);
    expect(applyRegistrationPatch(base, { name: '두잉' }).name).toBe('두잉');
    expect(applyRegistrationPatch(base, (current) => ({ tagline: `${current.members.length}명` })).tagline).toBe('1명');
  });
});

describe('lockedApplicantFieldsOf', () => {
  it('계정 값이 명단 규칙에 맞으면 1행 네 칸을 모두 잠근다', () => {
    expect([...lockedApplicantFieldsOf(APPLICANT)].sort()).toEqual(['department', 'name', 'phone', 'studentId']);
  });

  // Review Focus 2 — 고칠 수 없는 잠긴 칸에 오류가 남으면 신청을 끝낼 길이 없다.
  it.each([
    ['학과가 비었을 때', { major: '' }, 'department'],
    ['학과가 수식 시작 문자로 시작할 때', { major: '=회계학과' }, 'department'],
    ['학과가 50자를 넘을 때', { major: '가'.repeat(51) }, 'department'],
    ['전화번호가 가입 형식으로 맞춰지지 않을 때', { phone: '02-123-4567' }, 'phone'],
  ] as const)('%s 그 칸만 열어 둔다', (_label, accountOverrides, unlockedField) => {
    const locked = lockedApplicantFieldsOf({ ...APPLICANT, ...accountOverrides });
    expect(locked.has(unlockedField)).toBe(false);
    expect(locked.has('name')).toBe(true);
    expect(locked.has('studentId')).toBe(true);
  });
});

describe('collectRegistrationIssues', () => {
  it('다 채우면 이슈가 없다', () => {
    expect(collectRegistrationIssues(filledCentralValues())).toEqual({});
  });

  it('경로를 점으로 이은 키에 메시지를 담는다', () => {
    const values = filledCentralValues();
    const issues = collectRegistrationIssues({
      ...values,
      members: values.members.map((member, index) => (index === 1 ? { ...member, studentId: '123' } : member)),
    });
    expect(issues['members.1.studentId']).toBe('명단 2번째 행의 학번 형식이 올바르지 않습니다.');
  });
});

describe('applyRegistrationPatch', () => {
  it('소속(중앙/단과대)을 바꾸면 안내가 달라지므로 앞서 한 동의를 지우고, 다른 칸을 고치면 그대로 둔다', () => {
    const values = filledCentralValues();
    expect(applyRegistrationPatch(values, { centralClub: false })).toMatchObject({ privacyConsent: false, provisionConsent: false, noticeConsent: false });
    expect(applyRegistrationPatch(values, { centralClub: true, name: '새 이름' })).toMatchObject({ privacyConsent: true, provisionConsent: true, noticeConsent: true });
  });

  it('종교 동의는 종교 동아리를 벗어나면 풀려, 다시 종교로 돌아와도 체크된 채로 나타나지 않는다', () => {
    const religion = { ...filledCentralValues(), division: '종교' };
    expect(applyRegistrationPatch(religion, { name: '새 이름' }).sensitiveConsent).toBe(true);
    const academic = applyRegistrationPatch(religion, { division: '학술' });
    expect(applyRegistrationPatch(academic, { division: '종교' }).sensitiveConsent).toBe(false);
  });
});

describe('isNameTaken', () => {
  // Review Focus 3 — 입력을 바꾼 뒤 늦게 온 옛 이름의 응답이 지금 이름에 붙지 않게 한다.
  it('확인한 이름이 지금 이름과 같고 available:false 일 때만 참이다', () => {
    expect(isNameTaken('두잉', '두잉', false)).toBe(true);
    expect(isNameTaken(' 두잉 ', '두잉', false)).toBe(true);
    expect(isNameTaken('두잉 코딩', '두잉', false)).toBe(false);
    expect(isNameTaken('두잉', '두잉', true)).toBe(false);
    expect(isNameTaken('두잉', '두잉', undefined)).toBe(false);
  });
});

describe('toSubmitPayload', () => {
  it('중앙동아리 — 1행은 회장, 고른 행은 부회장·총무로 표시하고 글의 앞뒤 공백을 뗀다', () => {
    const payload = toSubmitPayload(filledCentralValues());
    expect(payload).toMatchObject({
      name: '두잉 코딩',
      category: 'ACADEMIC',
      centralClub: true,
      division: '학술',
      college: null,
      department: null,
      tagline: '코드로 함께 자라요',
      description: '매주 모여 코드를 써요',
      logoUrl: null,
      memberCount: null,
      advisor: { name: '이교수', department: '컴퓨터공학과' },
      advisorConsentConfirmed: true,
      bylawsText: '제1조 목적',
      bylawsCoversMembership: true,
      bylawsCoversOfficers: true,
      bylawsCoversFinance: true,
      privacyConsent: true,
      provisionConsent: true,
      noticeConsent: true,
      // 종교 동아리가 아니면 체크가 남아 있어도 보내지 않는다.
      sensitiveConsent: false,
    });
    expect(toSubmitPayload({ ...filledCentralValues(), division: '종교' }).sensitiveConsent).toBe(true);
    expect(payload.members).toHaveLength(25);
    expect(payload.members.slice(0, 4).map((member) => member.officerRole)).toEqual([
      'LEADER',
      'VICE_LEADER',
      'TREASURER',
      null,
    ]);
    expect(payload.members[0]).toEqual({
      name: '김두잉',
      studentId: '20260001',
      department: '컴퓨터공학과',
      phone: '010-1234-5678',
      officerRole: 'LEADER',
    });
  });

  // Review Focus 5 — 종류를 바꿔도 적어 둔 명단은 지우지 않지만, 단과대로는 명단을 보내지 않는다.
  it('중앙에서 단과대로 바꾸면 남은 명단·임원은 보내지 않고 회원 수를 숫자로 보낸다', () => {
    const payload = toSubmitPayload({
      ...filledCentralValues(),
      centralClub: false,
      college: 'IT_ENGINEERING',
      department: '  ',
      memberCount: '12',
      advisorName: '',
      advisorDepartment: '',
      bylawsText: '',
    });
    expect(payload).toMatchObject({
      centralClub: false,
      division: null,
      college: 'IT_ENGINEERING',
      department: null,
      memberCount: 12,
      members: [],
      advisor: null,
      advisorConsentConfirmed: false,
      bylawsText: null,
      bylawsCoversMembership: false,
      bylawsCoversOfficers: false,
      bylawsCoversFinance: false,
    });
  });

  it('올린 로고 URL 은 그대로 보낸다', () => {
    expect(toSubmitPayload({ ...filledCentralValues(), logoUrl: 'https://cdn.test/club/logo/a.png' }).logoUrl).toBe(
      'https://cdn.test/club/logo/a.png',
    );
  });
});

describe('registrationFieldId', () => {
  it('경로의 점을 하이픈으로 바꿔 DOM id 로 쓴다', () => {
    expect(registrationFieldId('members.3.studentId')).toBe('club-registration-members-3-studentId');
  });
});

describe('syncApplicantRow — 설정에서 고친 내 정보를 명단 1행에 옮긴다', () => {
  it('계정 값으로 잠근 칸만 바꾸고, 직접 적은 칸·행 키·다른 행은 그대로 둔다', () => {
    const account = { ...APPLICANT, major: undefined };
    const base = emptyRegistrationValues(account);
    const [applicantMember] = base.members;
    const values = {
      ...base,
      members: [
        { ...applicantMember!, department: '직접 적은 학과' },
        { rowKey: 'other', name: '회원', studentId: '20260002', department: '경영학과', phone: '010-2000-0002' },
      ],
    };
    const renamed = { ...account, name: '김새름', phone: '010-9999-0000' };

    const synced = syncApplicantRow(values, renamed, lockedApplicantFieldsOf(renamed));

    expect(synced.members[0]).toEqual({
      rowKey: applicantMember!.rowKey,
      name: '김새름',
      studentId: '20260001',
      department: '직접 적은 학과',
      phone: '010-9999-0000',
    });
    expect(synced.members[1]).toBe(values.members[1]);
  });

  it('비어 있어 직접 적던 학과를 설정에서 채우면 그 칸도 계정 값이 된다', () => {
    const base = emptyRegistrationValues({ ...APPLICANT, major: undefined });
    const values = { ...base, members: [{ ...base.members[0]!, department: '직접 적은 학과' }] };
    expect(syncApplicantRow(values, APPLICANT, lockedApplicantFieldsOf(APPLICANT)).members[0]?.department).toBe('컴퓨터공학과');
  });

  it('바뀐 것이 없으면 같은 값을 돌려준다', () => {
    const values = emptyRegistrationValues(APPLICANT);
    expect(syncApplicantRow(values, APPLICANT, lockedApplicantFieldsOf(APPLICANT))).toBe(values);
  });
});
