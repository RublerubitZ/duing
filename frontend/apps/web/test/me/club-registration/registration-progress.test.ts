import { describe, expect, it } from 'vitest';

import {
  computeRegistrationProgress,
  sectionOfIssueKey,
} from '@/app/me/club-registration/_lib/registrationProgress';

describe('sectionOfIssueKey', () => {
  it.each([
    ['name', 'basic'],
    ['centralClub', 'basic'],
    ['logoUrl', 'intro'],
    ['members', 'review'],
    ['members.3.phone', 'review'],
    ['treasurerRowKey', 'review'],
    ['noticeConsent', 'representative'],
  ])('%s → %s', (issueKey, sectionId) => {
    expect(sectionOfIssueKey(issueKey)).toBe(sectionId);
  });
});

describe('computeRegistrationProgress', () => {
  it('이슈가 없으면 네 섹션 모두 완료이고 신청할 수 있다고 안내한다', () => {
    const progress = computeRegistrationProgress({}, false, true);
    expect(progress.doneCount).toBe(4);
    expect(progress.firstIncompleteSectionId).toBeNull();
    expect(progress.items.every((item) => item.status === 'done' && item.trailing === '완료')).toBe(true);
    expect(progress.guidance).toEqual({ long: '결과는 알림과 마이페이지로 알려 드려요.', short: '모두 채움', tone: 'done' });
    expect(progress.speech).toBe('4개 섹션 중 4개 완료');
  });

  it('섹션별 남은 칸 수를 세고 — 명단 여러 행 오류는 명단 한 칸으로 — 첫 미완료 섹션을 다음 섹션으로 표시한다', () => {
    const progress = computeRegistrationProgress(
      {
        name: '동아리 이름을 입력해 주세요.',
        category: '카테고리를 선택해 주세요.',
        members: '중앙동아리 명단은 25명 이상이어야 합니다.',
        'members.1.studentId': '명단 2번째 행의 학번 형식이 올바르지 않습니다.',
        'members.4.phone': '명단 5번째 행의 전화번호 형식이 올바르지 않습니다.',
        viceLeaderRowKey: '부회장을 골라 주세요.',
        privacyConsent: '개인정보 수집·이용에 동의해야 합니다.',
      },
      false,
      true,
    );
    expect(progress.items.map(({ id, status, trailing }) => ({ id, status, trailing }))).toEqual([
      { id: 'basic', status: 'next', trailing: '2개 남음' },
      { id: 'intro', status: 'done', trailing: '완료' },
      { id: 'review', status: 'todo', trailing: '2개 남음' },
      { id: 'representative', status: 'todo', trailing: '1개 남음' },
    ]);
    expect(progress.doneCount).toBe(1);
    expect(progress.firstIncompleteSectionId).toBe('basic');
    expect(progress.guidance).toEqual({ long: '남은 항목을 채우면 보낼 수 있어요.', short: '3개 섹션 남음', tone: 'pending' });
  });

  it('제출을 시도한 뒤에는 남은 섹션을 확인 필요로 바꾼다', () => {
    const progress = computeRegistrationProgress({ tagline: '한 줄 소개는 1~20자여야 합니다.' }, true, true);
    expect(progress.items.find((item) => item.id === 'intro')?.status).toBe('error');
    expect(progress.firstIncompleteSectionId).toBe('intro');
    expect(progress.guidance).toEqual({ long: '확인이 필요한 섹션이 1개 있어요', short: '확인할 섹션 1개', tone: 'error' });
  });

  it('종류를 고르기 전에는 심사 자료를 완료로 세지 않고 1개 남음으로 센다', () => {
    const progress = computeRegistrationProgress({ centralClub: '중앙동아리인지 단과대 동아리인지 골라 주세요.' }, false, false);
    expect(progress.items.map(({ id, status, trailing }) => ({ id, status, trailing }))).toEqual([
      { id: 'basic', status: 'next', trailing: '1개 남음' },
      { id: 'intro', status: 'done', trailing: '완료' },
      { id: 'review', status: 'todo', trailing: '1개 남음' },
      { id: 'representative', status: 'done', trailing: '완료' },
    ]);
    expect(progress.doneCount).toBe(2);
  });
});
