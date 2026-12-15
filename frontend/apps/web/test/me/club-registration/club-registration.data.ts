import type { ClubStatus, MyClubRegistrationSummary, User } from '@duing/types';

/** 신청자 — 계정 값이 명단 규칙에 모두 맞는 학생. */
export const APPLICANT: User = {
  id: 1,
  studentId: '20260001',
  name: '김두잉',
  phone: '010-1234-5678',
  grade: 'SOPHOMORE',
  role: 'STUDENT',
  college: 'IT_ENGINEERING',
  major: '컴퓨터공학과',
};

/** 스프레드시트에서 붙여 넣을 회원 24명 — 신청자와 합쳐 중앙 최소 25명. */
export const PASTED_ROSTER_ROWS = Array.from({ length: 24 }, (_, index) => {
  const sequence = String(index + 2).padStart(4, '0');
  return { name: `회원${index + 2}`, studentId: `2026${sequence}`, department: '경영학과', phone: `010-2000-${sequence}` };
});

export const PASTED_ROSTER_TEXT = [
  '이름\t학번\t학과\t전화번호',
  ...PASTED_ROSTER_ROWS.map((row) => [row.name, row.studentId, row.department, row.phone].join('\t')),
].join('\n');

export function summaryOf(
  status: ClubStatus,
  overrides: Partial<MyClubRegistrationSummary> = {},
): MyClubRegistrationSummary {
  return {
    registrationId: 5,
    clubId: 77,
    clubName: '두잉 코딩',
    centralClub: true,
    status,
    rejectionReason: status === 'REJECTED' ? '회칙에 회계 조항이 없습니다.' : null,
    submittedAt: '2026-12-20T01:00:00Z',
    reviewedAt: status === 'PENDING_APPROVAL' ? null : '2026-12-22T02:00:00Z',
    ...overrides,
  };
}
