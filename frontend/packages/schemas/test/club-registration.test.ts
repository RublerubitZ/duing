import { describe, expect, it } from 'vitest';
import { isClubCategory } from '@duing/types';
import { CLUB_REGISTRATION_REQUIREMENTS, clubRegistrationFormSchema } from '../src/index';
import type { ClubRegistrationFormValues, ClubRegistrationMemberRow } from '../src/index';

function memberRow(sequence: number, overrides: Partial<ClubRegistrationMemberRow> = {}): ClubRegistrationMemberRow {
  const padded = String(sequence).padStart(4, '0');
  return {
    rowKey: `row-${sequence}`,
    name: `회원${sequence}`,
    studentId: `2026${padded}`,
    department: '경영학과',
    phone: `010-2000-${padded}`,
    ...overrides,
  };
}

function rosterOf(size: number): ClubRegistrationMemberRow[] {
  return Array.from({ length: size }, (_, index) => memberRow(index + 1));
}

function centralValues(overrides: Partial<ClubRegistrationFormValues> = {}): ClubRegistrationFormValues {
  return {
    name: '두잉 코딩',
    category: 'ACADEMIC',
    centralClub: true,
    division: '학술',
    college: '',
    department: '',
    tagline: '코드로 함께 자라요',
    description: '매주 모여 코드를 써요',
    logoUrl: '',
    memberCount: '',
    members: rosterOf(25),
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
    sensitiveConsent: false,
    ...overrides,
  };
}

function collegeValues(overrides: Partial<ClubRegistrationFormValues> = {}): ClubRegistrationFormValues {
  return centralValues({
    centralClub: false,
    division: '',
    college: 'IT_ENGINEERING',
    memberCount: '12',
    members: [memberRow(1)],
    viceLeaderRowKey: '',
    treasurerRowKey: '',
    advisorName: '',
    advisorDepartment: '',
    advisorConsentConfirmed: false,
    bylawsText: '',
    bylawsCoversMembership: false,
    bylawsCoversOfficers: false,
    bylawsCoversFinance: false,
    ...overrides,
  });
}

function issuesOf(values: ClubRegistrationFormValues): Record<string, string> {
  const parsed = clubRegistrationFormSchema.safeParse(values);
  if (parsed.success) return {};
  const issues: Record<string, string> = {};
  for (const issue of parsed.error.issues) {
    const key = issue.path.map(String).join('.');
    if (issues[key] === undefined) issues[key] = issue.message;
  }
  return issues;
}

describe('CLUB_REGISTRATION_REQUIREMENTS — 백엔드 정책 값의 사본', () => {
  it('스펙 §5 의 숫자와 분과 6개를 그대로 담는다', () => {
    expect(CLUB_REGISTRATION_REQUIREMENTS).toMatchObject({
      CENTRAL_MIN_MEMBERS: 25,
      MAX_ROSTER_SIZE: 300,
      COLLEGE_MIN_MEMBERS: 1,
      COLLEGE_MAX_MEMBER_COUNT: 999,
      TAGLINE_MAX: 20,
      DESCRIPTION_MAX: 1500,
      BYLAWS_MAX: 20000,
      DIVISIONS: ['문화예술', '사회', '스포츠레저', '전시창작', '종교', '학술'],
    });
  });
});

describe('clubRegistrationFormSchema — 중앙동아리', () => {
  it('25명 명단·임원·지도교수·회칙을 갖추면 통과한다', () => {
    expect(issuesOf(centralValues())).toEqual({});
  });

  it('명단이 24명이면 인원 요건에 걸리고, 25명이면 통과한다(경계)', () => {
    expect(issuesOf(centralValues({ members: rosterOf(24) })).members).toBe('중앙동아리 명단은 25명 이상이어야 합니다.');
    expect(issuesOf(centralValues({ members: rosterOf(25) })).members).toBeUndefined();
  });

  it('명단이 300명을 넘으면 거부한다', () => {
    expect(issuesOf(centralValues({ members: rosterOf(300) })).members).toBeUndefined();
    expect(issuesOf(centralValues({ members: rosterOf(301) })).members).toBe('명단은 300명 이하여야 합니다.');
  });

  it('분과는 6개 목록 안에서만 받는다', () => {
    expect(issuesOf(centralValues({ division: '' })).division).toBe('중앙동아리는 분과를 선택해야 합니다.');
    expect(issuesOf(centralValues({ division: '음악' })).division).toBe('중앙동아리는 분과를 선택해야 합니다.');
    expect(issuesOf(centralValues({ division: '전시창작' })).division).toBeUndefined();
  });

  it('부회장·총무를 고르지 않으면 각 칸에 알린다(프론트 전용 문장)', () => {
    const issues = issuesOf(centralValues({ viceLeaderRowKey: '', treasurerRowKey: '' }));
    expect(issues.viceLeaderRowKey).toBe('부회장을 골라 주세요.');
    expect(issues.treasurerRowKey).toBe('총무를 골라 주세요.');
  });

  it('부회장과 총무를 한 사람이 겸할 수 없다', () => {
    expect(issuesOf(centralValues({ treasurerRowKey: 'row-2' })).treasurerRowKey).toBe(
      '부회장과 총무는 다른 사람이어야 합니다.',
    );
  });

  it('회장(1행, 신청자)은 부회장·총무를 겸할 수 없다', () => {
    expect(issuesOf(centralValues({ viceLeaderRowKey: 'row-1' })).viceLeaderRowKey).toBe(
      '회장은 부회장·총무를 겸할 수 없습니다.',
    );
  });

  it('명단에 없는 행을 가리키는 임원 선택(지운 행)은 고르지 않은 것으로 본다', () => {
    expect(issuesOf(centralValues({ viceLeaderRowKey: 'row-deleted' })).viceLeaderRowKey).toBe('부회장을 골라 주세요.');
  });

  it('학번이 겹치면 두 행 모두에 행 번호(1부터)로 알린다(프론트 전용 문장)', () => {
    const members = rosterOf(25);
    members[4] = memberRow(5, { studentId: '20260002' });
    const issues = issuesOf(centralValues({ members }));
    expect(issues['members.1.studentId']).toBe('명단 2번째 행의 학번이 다른 행과 겹칩니다.');
    expect(issues['members.4.studentId']).toBe('명단 5번째 행의 학번이 다른 행과 겹칩니다.');
  });

  it('학번·전화번호 형식 오류는 행 번호와 항목 이름만 담고 입력값은 담지 않는다', () => {
    const members = rosterOf(25);
    members[2] = memberRow(3, { studentId: '2026003', phone: '01099998888' });
    const issues = issuesOf(centralValues({ members }));
    expect(issues['members.2.studentId']).toBe('명단 3번째 행의 학번 형식이 올바르지 않습니다.');
    expect(issues['members.2.phone']).toBe('명단 3번째 행의 전화번호 형식이 올바르지 않습니다.');
    expect(Object.values(issues).join(' ')).not.toMatch(/2026003|01099998888/);
  });

  it.each(['=SUM(A1)', '+82', '-1', '@admin', '김\t두잉', '김\n두잉', '김두잉\n'])(
    '명단 이름·학과가 수식 시작 문자로 시작하거나 탭·줄바꿈을 품으면(%j) 거부한다 — 끝의 줄바꿈도',
    (dangerous) => {
      const members = rosterOf(25);
      members[1] = memberRow(2, { name: dangerous, department: dangerous });
      const issues = issuesOf(centralValues({ members }));
      expect(issues['members.1.name']).toBe('명단 2번째 행의 이름은 = + - @ 로 시작하거나 탭·줄바꿈을 포함할 수 없습니다.');
      expect(issues['members.1.department']).toBe(
        '명단 2번째 행의 학과는 = + - @ 로 시작하거나 탭·줄바꿈을 포함할 수 없습니다.',
      );
    },
  );

  it('명단 이름·학과는 비울 수 없고 50자를 넘을 수 없다', () => {
    const members = rosterOf(25);
    members[1] = memberRow(2, { name: '  ', department: '가'.repeat(51) });
    const issues = issuesOf(centralValues({ members }));
    expect(issues['members.1.name']).toBe('명단 2번째 행의 이름은 1~50자여야 합니다.');
    expect(issues['members.1.department']).toBe('명단 2번째 행의 학과는 1~50자여야 합니다.');
  });

  it('지도교수·회칙·회칙 3항목은 필수다', () => {
    const issues = issuesOf(
      centralValues({
        advisorName: '',
        advisorDepartment: '',
        advisorConsentConfirmed: false,
        bylawsText: '',
        bylawsCoversMembership: false,
        bylawsCoversOfficers: false,
        bylawsCoversFinance: false,
      }),
    );
    expect(issues).toMatchObject({
      advisorName: '지도교수 이름은 1~50자여야 합니다.',
      advisorDepartment: '지도교수 소속은 1~100자여야 합니다.',
      advisorConsentConfirmed: '지도교수에게 승낙을 받았는지 확인해 주세요.',
      bylawsText: '중앙동아리는 회칙을 입력해야 합니다.',
      bylawsCoversMembership: '회칙에 회원의 자격 및 의무가 들어 있는지 확인해 주세요.',
      bylawsCoversOfficers: '회칙에 임원의 구성 및 역할이 들어 있는지 확인해 주세요.',
      bylawsCoversFinance: '회칙에 동아리 재정 및 회계 관리가 들어 있는지 확인해 주세요.',
    });
  });

  it('회칙은 20,000자까지 받는다', () => {
    expect(issuesOf(centralValues({ bylawsText: '가'.repeat(20000) })).bylawsText).toBeUndefined();
    expect(issuesOf(centralValues({ bylawsText: '가'.repeat(20001) })).bylawsText).toBe('회칙은 20,000자 이하여야 합니다.');
  });
});

describe('clubRegistrationFormSchema — 단과대 동아리(완화 요건)', () => {
  it('명단 없이 회원 수만 적어도 통과한다 — 지도교수·회칙은 선택', () => {
    expect(issuesOf(collegeValues())).toEqual({});
  });

  it('중앙 때 적어 둔 명단·임원이 남아 있어도 단과대 검사는 그것을 보지 않는다', () => {
    expect(issuesOf(collegeValues({ members: rosterOf(3), viceLeaderRowKey: 'row-9' }))).toEqual({});
  });

  it.each(['', '0', '1000', '12a', '-3'])('회원 수 %j 는 1~999 숫자가 아니라 거부한다', (memberCount) => {
    expect(issuesOf(collegeValues({ memberCount })).memberCount).toBe('회원 수는 1~999명이어야 합니다.');
  });

  it.each(['1', '999'])('회원 수 %s 는 받는다(경계)', (memberCount) => {
    expect(issuesOf(collegeValues({ memberCount })).memberCount).toBeUndefined();
  });

  it('단과대학은 필수, 학과는 선택이지만 50자를 넘을 수 없다', () => {
    const issues = issuesOf(collegeValues({ college: '', department: '가'.repeat(51) }));
    expect(issues.college).toBe('단과대 동아리는 소속 단과대학을 선택해야 합니다.');
    expect(issues.department).toBe('학과는 50자 이하여야 합니다.');
  });

  it('지도교수를 한 칸이라도 적으면 이름·소속·승낙 확인을 모두 요구한다', () => {
    const issues = issuesOf(collegeValues({ advisorName: '이교수' }));
    expect(issues.advisorDepartment).toBe('지도교수 소속은 1~100자여야 합니다.');
    expect(issues.advisorConsentConfirmed).toBe('지도교수에게 승낙을 받았는지 확인해 주세요.');
  });

  it('회칙을 적어도 3항목 체크는 막지 않는다', () => {
    expect(issuesOf(collegeValues({ bylawsText: '제1조 목적' }))).toEqual({});
  });
});

describe('clubRegistrationFormSchema — 공통', () => {
  it('종류(중앙/단과대)를 고르지 않으면 그것만 요구하고 종류별 요건은 아직 보지 않는다', () => {
    const issues = issuesOf(centralValues({ centralClub: null, division: '', members: [] }));
    expect(issues.centralClub).toBe('중앙동아리인지 단과대 동아리인지 골라 주세요.');
    expect(issues.members).toBeUndefined();
    expect(issues.division).toBeUndefined();
  });

  it('종교 동아리(분과·카테고리)만 민감정보(종교) 별도 동의를 백엔드와 같은 문장으로 요구한다', () => {
    const expectedIssue = { sensitiveConsent: '종교 동아리는 민감정보(종교) 처리에 명단의 모든 분에게 따로 동의를 받아야 합니다.' };
    expect(issuesOf(centralValues({ division: '종교' }))).toEqual(expectedIssue);
    expect(issuesOf(centralValues({ category: 'RELIGION' }))).toEqual(expectedIssue);
    expect(issuesOf(centralValues({ division: '종교', sensitiveConsent: true }))).toEqual({});
  });

  it('이름·카테고리·한 줄 소개·활동 소개·동의 3개를 백엔드와 같은 문장으로 검사한다', () => {
    const issues = issuesOf(
      centralValues({
        name: '가'.repeat(101),
        category: '',
        tagline: '가'.repeat(21),
        description: '   ',
        privacyConsent: false,
        provisionConsent: false,
        noticeConsent: false,
      }),
    );
    expect(issues).toMatchObject({
      name: '동아리 이름은 100자 이하여야 합니다.',
      category: '카테고리를 선택해 주세요.',
      tagline: '한 줄 소개는 1~20자여야 합니다.',
      description: '활동 소개는 1~1,500자여야 합니다.',
      privacyConsent: '개인정보 수집·이용에 동의해야 합니다.',
      provisionConsent: '개인정보 제3자 제공에 동의해야 합니다.',
      noticeConsent: '정보를 적은 분들에게 제출 사실과 목적을 미리 알렸는지 확인해 주세요.',
    });
    expect(issuesOf(centralValues({ name: '  ' })).name).toBe('동아리 이름을 입력해 주세요.');
  });

  it('이름·한 줄 소개에 줄바꿈 등 제어 문자가 들어 있으면 백엔드와 같은 문장으로 거부한다 — 앞뒤 공백으로 떼이는 끝 줄바꿈은 받는다', () => {
    const issues = issuesOf(centralValues({ name: '두잉\t코딩', tagline: '코드로\n자라요' }));
    expect(issues.name).toBe('동아리 이름에 줄바꿈이나 제어 문자를 넣을 수 없습니다.');
    expect(issues.tagline).toBe('한 줄 소개에 줄바꿈이나 제어 문자를 넣을 수 없습니다.');
    expect(issuesOf(centralValues({ name: '두잉\u0000코딩' })).name).toBe('동아리 이름에 줄바꿈이나 제어 문자를 넣을 수 없습니다.');
    expect(issuesOf(centralValues({ name: '두잉 코딩\n', tagline: '코드로 자라요\n' }))).toEqual({});
  });

  it('길이 경계 — 이름 100자는 받고, 지도교수 이름 51자·소속 101자·명단 이름 51자는 거부한다', () => {
    expect(issuesOf(centralValues({ name: '가'.repeat(100) })).name).toBeUndefined();
    const members = rosterOf(25);
    members[1] = memberRow(2, { name: '가'.repeat(51) });
    const issues = issuesOf(
      centralValues({ advisorName: '가'.repeat(51), advisorDepartment: '가'.repeat(101), members }),
    );
    expect(issues.advisorName).toBe('지도교수 이름은 1~50자여야 합니다.');
    expect(issues.advisorDepartment).toBe('지도교수 소속은 1~100자여야 합니다.');
    expect(issues['members.1.name']).toBe('명단 2번째 행의 이름은 1~50자여야 합니다.');
    expect(issuesOf(centralValues({ advisorName: '가'.repeat(50), advisorDepartment: '가'.repeat(100) }))).toEqual({});
  });

  it('활동 소개는 1,500자까지 받는다', () => {
    expect(issuesOf(centralValues({ description: '가'.repeat(1500) })).description).toBeUndefined();
    expect(issuesOf(centralValues({ description: '가'.repeat(1501) })).description).toBe('활동 소개는 1~1,500자여야 합니다.');
  });
});

describe('isClubCategory', () => {
  it('서버 분류 8개만 받는다', () => {
    expect(isClubCategory('ACADEMIC')).toBe(true);
    expect(isClubCategory('OTHER')).toBe(true);
    expect(isClubCategory('')).toBe(false);
    expect(isClubCategory('MUSIC')).toBe(false);
    expect(isClubCategory(3)).toBe(false);
  });
});
