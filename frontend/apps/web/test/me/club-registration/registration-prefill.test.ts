import { describe, expect, it } from 'vitest';

import { collectRegistrationIssues } from '@/app/me/club-registration/_lib/registrationForm';
import { detailToRegistrationValues, prefillNotice } from '@/app/me/club-registration/_lib/registrationPrefill';
import { APPLICANT, detailOf } from './club-registration.data';

describe('detailToRegistrationValues', () => {
  it('파기 전 반려 신청은 명단·임원·지도교수·회칙까지 채우고, 동의 2개만 다시 받는다', () => {
    const values = detailToRegistrationValues(detailOf(), APPLICANT);
    expect(values).toMatchObject({
      name: '두잉 코딩',
      category: 'ACADEMIC',
      centralClub: true,
      division: '학술',
      tagline: '코드로 함께 자라요',
      description: '매주 모여 코드를 써요',
      advisorName: '이교수',
      advisorDepartment: '컴퓨터공학과',
      advisorConsentConfirmed: true,
      bylawsText: '제1조 목적',
      privacyConsent: false,
      noticeConsent: false,
    });
    expect(values.members).toHaveLength(25);
    expect(values.members[1]).toMatchObject({ name: '회원2', studentId: '20260002' });
    expect(values.viceLeaderRowKey).toBe(values.members[1]?.rowKey);
    expect(values.treasurerRowKey).toBe(values.members[2]?.rowKey);
    expect(Object.keys(collectRegistrationIssues(values)).sort()).toEqual(['noticeConsent', 'privacyConsent']);
  });

  it('1행은 지금 계정 값으로 다시 채운다 — 제출 뒤 계정 전화번호가 바뀌었을 수 있다', () => {
    const values = detailToRegistrationValues(detailOf(), { ...APPLICANT, phone: '010-5555-6666' });
    expect(values.members[0]).toMatchObject({ name: '김두잉', studentId: '20260001', phone: '010-5555-6666' });
  });

  it('파기 뒤에는 명단 없이 1행(본인)만 남기고 임원·지도교수를 비운다', () => {
    const values = detailToRegistrationValues(
      detailOf('REJECTED', { members: null, advisor: null, advisorConsentConfirmed: false, purged: true }),
      APPLICANT,
    );
    expect(values.members).toHaveLength(1);
    expect(values.viceLeaderRowKey).toBe('');
    expect(values.treasurerRowKey).toBe('');
    expect(values.advisorName).toBe('');
    expect(values.advisorConsentConfirmed).toBe(false);
  });

  it('단과대 신청은 회원 수를 글로 옮긴다', () => {
    const values = detailToRegistrationValues(
      detailOf('REJECTED', {
        centralClub: false,
        division: null,
        college: 'IT_ENGINEERING',
        memberCount: 12,
        minMembersRequired: 1,
        members: null,
        advisor: null,
        advisorConsentConfirmed: false,
      }),
      APPLICANT,
    );
    expect(values).toMatchObject({ centralClub: false, college: 'IT_ENGINEERING', division: '', memberCount: '12' });
  });
});

describe('prefillNotice', () => {
  it('중앙 신청이 파기·복호화 실패면 명단·지도교수를 다시 적어 달라고 알리고, 그 밖에는 null', () => {
    expect(prefillNotice(detailOf('REJECTED', { purged: true, members: null }))).toBe(
      '보관 기간이 지나 명단·지도교수 정보는 파기됐어요. 다시 적어 주세요.',
    );
    expect(prefillNotice(detailOf('REJECTED', { detailsUnavailable: true, members: null }))).toBe(
      '명단·지도교수 정보를 불러오지 못했어요. 다시 적어 주세요.',
    );
    expect(prefillNotice(detailOf())).toBeNull();
  });

  it('단과대 신청은 명단이 없으니 지도교수만 다룬다', () => {
    const collegeDetail = { centralClub: false, division: null, college: 'IT_ENGINEERING', members: null, advisor: null } as const;
    expect(prefillNotice(detailOf('REJECTED', { ...collegeDetail, purged: true }))).toBe(
      '보관 기간이 지나 지도교수 정보는 파기됐어요. 적었다면 다시 적어 주세요.',
    );
    expect(prefillNotice(detailOf('REJECTED', { ...collegeDetail, detailsUnavailable: true }))).toBe(
      '지도교수 정보를 불러오지 못했어요. 적었다면 다시 적어 주세요.',
    );
  });
});
