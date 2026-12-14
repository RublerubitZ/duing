import { describe, expect, it } from 'vitest';
import type { RecruitmentClosedVia } from '@duing/types';
import { adminRecruitmentClosedViaLabel } from '@/app/admin/recruitments/_lib/recruitmentLabels';

describe('adminRecruitmentClosedViaLabel — 총동연 상세의 마감 경로(#1583, 이름 포함)', () => {
  it.each<[RecruitmentClosedVia, string]>([
    ['MANAGER', '운영진 홍길동 마감'],
    ['ADMIN_FORCE', '총동연 홍길동 강제 마감'],
    ['NEW_RECRUITMENT', '운영진 홍길동 새 모집 등록으로 마감'],
    ['CLUB_DEACTIVATION', '총동연 홍길동 운영 중단으로 일괄 마감'],
  ])('사람이 있는 경로 %s → %s', (closedVia, expected) => {
    expect(adminRecruitmentClosedViaLabel(closedVia, '홍길동')).toBe(expected);
  });

  it('사람이 있는 경로인데 이름이 비면 탈퇴한 회원으로 읽는다', () => {
    expect(adminRecruitmentClosedViaLabel('MANAGER', null)).toBe('운영진 탈퇴한 회원 마감');
    expect(adminRecruitmentClosedViaLabel('ADMIN_FORCE', undefined)).toBe('총동연 탈퇴한 회원 강제 마감');
  });

  it('자동 마감·폐쇄는 이름을 붙이지 않는다', () => {
    expect(adminRecruitmentClosedViaLabel('AUTO', null)).toBe('자동 마감(종료 7일 경과)');
    expect(adminRecruitmentClosedViaLabel('CLUB_CLOSURE', '홍길동')).toBe('동아리 폐쇄로 마감');
  });

  it('경로가 없거나 모르는 값이면 표기하지 않는다', () => {
    expect(adminRecruitmentClosedViaLabel(null, '홍길동')).toBeNull();
    expect(adminRecruitmentClosedViaLabel(undefined, undefined)).toBeNull();
    expect(adminRecruitmentClosedViaLabel('SOMETHING_NEW' as unknown as RecruitmentClosedVia, '홍길동')).toBeNull();
  });
});
