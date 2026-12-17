import { describe, expect, it } from 'vitest';
import type { AdminClubRegistration, ClubRegistrationMemberInput } from '@duing/types';

import {
  REQUIREMENT_RESULT_CLASS,
  REQUIREMENT_RESULT_LABEL,
  advisorCell,
  bylawsMetaText,
  officerCells,
  registrationHeadlineText,
  registrationSummaryText,
  requesterText,
  requirementLabel,
  rosterClipboardText,
} from '@/app/admin/clubs/[clubId]/_lib/clubRegistration';

const MEMBERS: ClubRegistrationMemberInput[] = [
  { name: '이신청', studentId: '20240001', department: '컴퓨터공학과', phone: '010-1111-2222', officerRole: 'LEADER' },
  { name: '김,부회장', studentId: '20240002', department: '경영학과', phone: '010-3333-4444', officerRole: 'VICE_LEADER' },
  { name: '박총무', studentId: '20240003', department: '회계학과', phone: '010-5555-6666', officerRole: 'TREASURER' },
  { name: '최회원', studentId: '20240004', department: '국어국문학과', phone: '010-7777-8888', officerRole: null },
];

function makeRegistration(overrides: Partial<AdminClubRegistration> = {}): AdminClubRegistration {
  return {
    registrationId: 31,
    clubId: 1,
    requester: { id: 10, name: '이신청', studentId: '20240001' },
    centralClub: true,
    memberCount: 25,
    minMembersRequired: 25,
    members: MEMBERS,
    advisor: { name: '김교수', department: '컴퓨터공학과' },
    detailsUnavailable: false,
    purged: false,
    advisorConsentConfirmed: true,
    bylawsText: '제1조 목적',
    bylawsCoversMembership: true,
    bylawsCoversOfficers: true,
    bylawsCoversFinance: true,
    requirementChecks: [],
    consentedAt: '2026-12-28T01:00:00Z',
    reviewedAt: null,
    purgedAt: null,
    purgeScheduledAt: null,
    ...overrides,
  };
}

describe('rosterClipboardText', () => {
  it('머리글 한 줄과 회원 줄을 탭으로만 칸을 나눠 잇는다 — 이름의 쉼표는 칸을 나누지 않는다', () => {
    const lines = rosterClipboardText(MEMBERS).split('\n');

    expect(lines).toHaveLength(5);
    expect(lines[0]).toBe('번호\t이름\t학번\t학과\t전화번호\t임원');
    expect(lines[2]?.split('\t')).toEqual(['2', '김,부회장', '20240002', '경영학과', '010-3333-4444', '부회장']);
    expect(lines[4]?.split('\t')).toEqual(['4', '최회원', '20240004', '국어국문학과', '010-7777-8888', '']);
  });
});

describe('officerCells', () => {
  it('중앙은 명단의 임원 표시로 회장·부회장·총무 칸을 차례로 만든다', () => {
    expect(officerCells(makeRegistration())).toEqual([
      { label: '회장', value: '이신청' },
      { label: '부회장', value: '김,부회장' },
      { label: '총무', value: '박총무' },
    ]);
  });

  it('중앙인데 명단을 읽지 못했으면(복호화 실패·파기) 세 칸 모두 알 수 없음으로 둔다', () => {
    expect(officerCells(makeRegistration({ members: null })).map((cell) => cell.value)).toEqual(['—', '—', '—']);
  });

  it('단과대는 회장 한 칸만 두고 신청자를 적는다(회장 = 신청자만 받는다)', () => {
    expect(officerCells(makeRegistration({ centralClub: false, members: null }))).toEqual([
      { label: '회장', value: '이신청(신청자)' },
    ]);
  });

  it('단과대 신청자가 탈퇴했으면(requester null) 회장을 "탈퇴한 회원"으로 적는다', () => {
    expect(officerCells(makeRegistration({ centralClub: false, members: null, requester: null }))).toEqual([
      { label: '회장', value: '탈퇴한 회원(신청자)' },
    ]);
  });
});

describe('requesterText·registrationHeadlineText', () => {
  it('신청자는 이름(학번)으로, 탈퇴해 null 이면 "탈퇴한 회원"으로 적는다', () => {
    expect(requesterText(makeRegistration())).toBe('이신청(20240001)');
    expect(requesterText(makeRegistration({ requester: null }))).toBe('탈퇴한 회원');
  });

  it('제목 줄 한 줄은 구분 · 신청 일시(KST) · 신청자 순이다', () => {
    // 2026-12-28T01:00Z = KST 2026-12-28 10:00. 신청 일시는 제출 때 함께 찍힌 동의 시각이다.
    expect(registrationHeadlineText(makeRegistration())).toBe('중앙동아리로 신청 · 2026.12.28 10:00 · 이신청(20240001)');
    expect(registrationHeadlineText(makeRegistration({ centralClub: false, requester: null }))).toBe(
      '단과대 동아리로 신청 · 2026.12.28 10:00 · 탈퇴한 회원',
    );
  });
});

describe('요건 점검 행 글·결과 라벨·색', () => {
  it('행의 왼쪽 글은 요건과 신청 값을 함께 적는다 — 단과대 임원 요건은 회장(신청자)뿐이다', () => {
    const central = makeRegistration({ memberCount: 26 });
    expect(requirementLabel('MEMBERS', central)).toBe('회원 25명 이상 · 26명');
    expect(requirementLabel('OFFICERS', central)).toBe('회장 · 부회장 · 총무 각 1명');
    expect(requirementLabel('ADVISOR', central)).toBe('지도교수 승낙');
    expect(requirementLabel('BYLAWS', central)).toBe('회칙 필수 3항목');

    const college = makeRegistration({ centralClub: false, memberCount: 6, minMembersRequired: 1 });
    expect(requirementLabel('MEMBERS', college)).toBe('회원 1명 이상 · 6명');
    expect(requirementLabel('OFFICERS', college)).toBe('회장(신청자)');
  });

  it('복호화 실패(UNAVAILABLE)는 "확인 불가"이고, 미충족 색이 아니라 파기됨과 같은 중립 톤이다', () => {
    expect(REQUIREMENT_RESULT_LABEL.UNAVAILABLE).toBe('확인 불가');
    expect(REQUIREMENT_RESULT_CLASS.UNAVAILABLE).toBe(REQUIREMENT_RESULT_CLASS.PURGED);
    expect(REQUIREMENT_RESULT_CLASS.UNAVAILABLE).not.toBe(REQUIREMENT_RESULT_CLASS.NOT_MET);
  });

  it('결과마다 라벨이 있다', () => {
    expect(REQUIREMENT_RESULT_LABEL).toEqual({
      MET: '충족',
      NOT_MET: '미충족',
      PURGED: '파기됨',
      UNAVAILABLE: '확인 불가',
      NOT_REQUIRED: '선택',
    });
  });
});

describe('advisorCell', () => {
  it('지도교수가 있으면 이름과, 둘째 줄에 소속·승낙 확인 여부를 적는다', () => {
    expect(advisorCell(makeRegistration())).toEqual({ name: '김교수', note: '컴퓨터공학과 · 승낙 확인' });
    expect(advisorCell(makeRegistration({ advisorConsentConfirmed: false }))).toEqual({
      name: '김교수',
      note: '컴퓨터공학과 · 승낙 확인 안 함',
    });
  });

  it('지도교수가 없으면 중앙은 "없음", 단과대는 선택 항목이라고 적고, 복호화 실패·파기 뒤에는 알 수 없음으로 적는다', () => {
    expect(advisorCell(makeRegistration({ advisor: null }))).toEqual({ name: '없음', note: null });
    expect(advisorCell(makeRegistration({ advisor: null, centralClub: false }))).toEqual({ name: '없음(선택 항목)', note: null });
    expect(advisorCell(makeRegistration({ advisor: null, detailsUnavailable: true }))).toEqual({ name: '—', note: null });
    expect(advisorCell(makeRegistration({ advisor: null, purged: true }))).toEqual({ name: '—', note: null });
  });
});

describe('bylawsMetaText', () => {
  it('글자 수(천 단위 쉼표)와 필수 3항목 체크를 사실대로 적는다', () => {
    expect(bylawsMetaText(makeRegistration({ bylawsText: '가'.repeat(2184) }))).toBe('2,184자 · 필수 3항목 포함 체크');
    expect(bylawsMetaText(makeRegistration({ bylawsCoversFinance: false }))).toBe('6자 · 필수 3항목 중 2개 포함 체크');
    // 본문을 내지 않았으면 글자 수 없이 체크만 적는다.
    expect(
      bylawsMetaText(
        makeRegistration({ bylawsText: null, bylawsCoversMembership: false, bylawsCoversOfficers: false, bylawsCoversFinance: false }),
      ),
    ).toBe('필수 3항목 중 0개 포함 체크');
  });
});

describe('registrationSummaryText', () => {
  const reviewed = { reviewedAt: '2026-12-30T05:00:00Z', purgeScheduledAt: '2027-02-13T19:45:00Z' };

  it('처리 뒤 파기 전이면 처리일·결과와 KST 파기 예정일을 적는다', () => {
    // 2027-02-13T19:45Z = KST 2027-02-14 04:45(파기 잡 실행 시각)
    expect(registrationSummaryText(makeRegistration(reviewed), 'ACTIVE')).toBe(
      '2026.12.30 승인 · 명단은 2027.02.14 파기 예정',
    );
    // 승인 뒤 운영 중단도 처리 결과는 승인이다.
    expect(registrationSummaryText(makeRegistration(reviewed), 'INACTIVE')).toBe(
      '2026.12.30 승인 · 명단은 2027.02.14 파기 예정',
    );
    expect(registrationSummaryText(makeRegistration(reviewed), 'REJECTED')).toBe(
      '2026.12.30 거절 · 명단은 2027.02.14 파기 예정',
    );
  });

  it('단과대는 명단을 받지 않으니 지도교수 정보라고 적는다', () => {
    expect(registrationSummaryText(makeRegistration({ ...reviewed, centralClub: false }), 'ACTIVE')).toBe(
      '2026.12.30 승인 · 지도교수 정보는 2027.02.14 파기 예정',
    );
    // 단과대가 지도교수(선택 항목)를 내지 않았으면 파기할 것이 없어 파기 예정을 적지 않는다.
    expect(
      registrationSummaryText(makeRegistration({ ...reviewed, centralClub: false, advisor: null }), 'ACTIVE'),
    ).toBe('2026.12.30 승인');
    expect(
      registrationSummaryText(makeRegistration({ centralClub: false, purged: true, reviewedAt: reviewed.reviewedAt }), 'ACTIVE'),
    ).toBe('보관 기간이 지나 지도교수 정보를 파기했습니다 (회원 25명 · 2026.12.30 처리)');
  });

  it('파기 뒤에는 파기 사실과 보존된 회원 수·처리일(KST)을 적고, 처리일이 없으면 회원 수만 적는다', () => {
    expect(
      registrationSummaryText(
        makeRegistration({ purged: true, reviewedAt: '2026-12-30T05:00:00Z', purgedAt: '2027-02-13T19:45:01Z' }),
        'ACTIVE',
      ),
    ).toBe('보관 기간이 지나 명단·지도교수 정보를 파기했습니다 (회원 25명 · 2026.12.30 처리)');
    expect(registrationSummaryText(makeRegistration({ purged: true, purgedAt: '2027-02-13T19:45:01Z' }), 'REJECTED')).toBe(
      '보관 기간이 지나 명단·지도교수 정보를 파기했습니다 (회원 25명)',
    );
  });

  it('처리일도 파기 예정일도 없으면 제목만 적는다', () => {
    expect(registrationSummaryText(makeRegistration(), 'ACTIVE')).toBe('신청 자료');
  });
});
