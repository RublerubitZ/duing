import { describe, expect, it } from 'vitest';

import { emptyRegistrationValues } from '@/app/me/club-registration/_lib/registrationForm';
import { detailToPreviewClub, toPreviewClub } from '@/app/me/club-registration/_lib/registrationPreview';
import { APPLICANT, detailOf } from './club-registration.data';

describe('toPreviewClub', () => {
  it('비어 있으면 자리 글·기타 분류·모집 없음으로 그리고 id 는 0 이다', () => {
    expect(toPreviewClub(emptyRegistrationValues(APPLICANT))).toMatchObject({
      id: 0,
      name: '동아리 이름',
      cat: '기타',
      scope: '중앙',
      tagline: null,
      logoUrl: null,
      activeRecruitment: null,
    });
  });

  it('중앙이면 분과를 카드 소속으로 넘긴다', () => {
    const values = {
      ...emptyRegistrationValues(APPLICANT),
      name: '두잉 코딩',
      category: 'ACADEMIC',
      centralClub: true,
      division: '학술',
      tagline: ' 코드로 함께 자라요 ',
      logoUrl: 'https://cdn.test/club/logo/a.png',
    };
    expect(toPreviewClub(values)).toMatchObject({
      name: '두잉 코딩',
      cat: '학술',
      scope: '중앙',
      division: '학술',
      college: null,
      department: null,
      tagline: '코드로 함께 자라요',
      logoUrl: 'https://cdn.test/club/logo/a.png',
    });
  });

  it('단과대면 단과대학·학과를 넘기고 남아 있는 분과 값은 쓰지 않는다', () => {
    const values = {
      ...emptyRegistrationValues(APPLICANT),
      centralClub: false,
      division: '학술',
      college: 'IT_ENGINEERING',
      department: '컴퓨터공학과',
    };
    expect(toPreviewClub(values)).toMatchObject({
      scope: '학과',
      division: null,
      college: 'IT_ENGINEERING',
      department: '컴퓨터공학과',
    });
  });
});

describe('detailToPreviewClub', () => {
  it('제출 내용으로 탐색 카드를 그린다 — id 0, 모집 없음', () => {
    expect(detailToPreviewClub(detailOf())).toMatchObject({
      id: 0,
      name: '두잉 코딩',
      cat: '학술',
      scope: '중앙',
      division: '학술',
      tagline: '코드로 함께 자라요',
      activeRecruitment: null,
    });
  });
});
