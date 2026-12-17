import { describe, expect, it } from 'vitest';

import { collectRegistrationIssues } from '@/app/me/club-registration/_lib/registrationForm';
import { detailToRegistrationValues, prefillNotice, reapplyNote } from '@/app/me/club-registration/_lib/registrationPrefill';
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
      provisionConsent: false,
      noticeConsent: false,
    });
    expect(values.members).toHaveLength(25);
    expect(values.members[1]).toMatchObject({ name: '회원2', studentId: '20260002' });
    expect(values.viceLeaderRowKey).toBe(values.members[1]?.rowKey);
    expect(values.treasurerRowKey).toBe(values.members[2]?.rowKey);
    expect(Object.keys(collectRegistrationIssues(values)).sort()).toEqual(['noticeConsent', 'privacyConsent', 'provisionConsent']);
  });

  it('총동연이 에디터로 고쳐 HTML 로 저장된 소개는 태그 없이 줄바꿈을 살려 옮긴다', () => {
    const descriptionOf = (description: string) =>
      detailToRegistrationValues(detailOf('REJECTED', { description }), APPLICANT).description;
    expect(descriptionOf('<p>매주 <strong>모여</strong> 코드를 써요</p><ul><li><p>A &amp; B</p></li><li><p>스터디</p></li></ul>')).toBe(
      '매주 모여 코드를 써요\n\nA & B\n스터디',
    );
    // 학생이 적은 글은 꺾쇠로 시작해도 그대로 둔다.
    expect(descriptionOf('<AI 스터디> 1 < 2\n\n\n 둘째 줄')).toBe('<AI 스터디> 1 < 2\n\n\n 둘째 줄');
  });

  it('1행은 지금 계정 값으로 다시 채운다 — 제출 뒤 계정 전화번호가 바뀌었을 수 있다', () => {
    const values = detailToRegistrationValues(detailOf(), { ...APPLICANT, phone: '010-5555-6666' });
    expect(values.members[0]).toMatchObject({ name: '김두잉', studentId: '20260001', phone: '010-5555-6666' });
  });

  it('파기 뒤에는 명단 없이 1행(본인)만 남기고 임원·지도교수를 비운다', () => {
    // 서버는 파기 뒤에도 저장해 둔 승낙 값(true 일 수 있다)을 그대로 준다 — 지도교수가 없으면 승낙도 옮기지 않는다.
    const values = detailToRegistrationValues(
      detailOf('REJECTED', { members: null, advisor: null, advisorConsentConfirmed: true, purged: true }),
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

describe('reapplyNote', () => {
  const collegeDetail = { centralClub: false, division: null, college: 'IT_ENGINEERING', members: null, advisor: null } as const;

  it.each([
    ['중앙 · 그대로', detailOf(), '적어 둔 내용은 그대로 불러와요.'],
    [
      '중앙 · 파기',
      detailOf('REJECTED', { purged: true, members: null, advisor: null }),
      '명단·지도교수 정보는 보관 기간이 지나 파기됐어요. 나머지 내용만 불러와요.',
    ],
    [
      '중앙 · 복호화 실패',
      detailOf('REJECTED', { detailsUnavailable: true, members: null, advisor: null }),
      '명단·지도교수 정보는 지금 불러올 수 없어요. 나머지 내용만 불러와요.',
    ],
    [
      '단과대 · 파기',
      detailOf('REJECTED', { ...collegeDetail, purged: true }),
      '지도교수 정보는 보관 기간이 지나 남아 있지 않아요. 나머지 내용만 불러와요.',
    ],
    [
      '단과대 · 복호화 실패',
      detailOf('REJECTED', { ...collegeDetail, detailsUnavailable: true }),
      '지도교수 정보는 지금 불러올 수 없어요. 나머지 내용만 불러와요.',
    ],
  ])('%s', (_label, detail, expected) => {
    expect(reapplyNote(detail)).toBe(expected);
  });
});
