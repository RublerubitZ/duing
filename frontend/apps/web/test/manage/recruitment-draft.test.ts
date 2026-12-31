import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  clearRecruitmentDraft,
  hasRecruitmentDraft,
  invalidatePendingRecruitmentDraftSaves,
  loadRecruitmentDraft,
  recruitmentDraftClearGeneration,
  saveRecruitmentDraft,
} from '@/app/manage/clubs/[clubId]/recruitments/_lib/recruitmentDraft';

describe('recruitmentDraft', () => {
  const owner = { userId: 1, clubId: 7 };
  const storageKey = 'duing:recruitment-draft:1:7';

  beforeEach(() => window.localStorage.clear());

  it('저장·복원·삭제', () => {
    saveRecruitmentDraft(owner, { title: '가을 모집', capacity: 10 });
    const loaded = loadRecruitmentDraft(owner);
    expect(loaded?.values.title).toBe('가을 모집');
    expect(typeof loaded?.savedAt).toBe('number');
    clearRecruitmentDraft(owner);
    expect(loadRecruitmentDraft(owner)).toBeNull();
  });

  // 세션이 끊긴 기기에서 같은 동아리의 다른 운영진이 로그인해도 남의 초안 배너가 뜨면 안 된다.
  it('같은 동아리라도 다른 사용자가 저장한 초안은 로드되지 않는다', () => {
    saveRecruitmentDraft(owner, { title: '이전 운영진이 쓰던 제목' });

    expect(loadRecruitmentDraft({ userId: 2, clubId: 7 })).toBeNull();
    expect(loadRecruitmentDraft(owner)?.values.title).toBe('이전 운영진이 쓰던 제목');
  });

  it('로그아웃 전에 묻는 판정 — 내 임시저장은 어느 동아리 것이든 있다고 보고, 다른 사용자 것은 세지 않는다', () => {
    expect(hasRecruitmentDraft(1)).toBe(false);
    saveRecruitmentDraft({ userId: 12, clubId: 7 }, { title: '다른 운영진의 글' });
    expect(hasRecruitmentDraft(1)).toBe(false);
    // 누구인지 모르면(내 정보 로딩·실패) 묻는 쪽으로 — 말없이 지우는 것보다 낫다.
    expect(hasRecruitmentDraft(undefined)).toBe(true);
    saveRecruitmentDraft({ userId: 1, clubId: 99 }, { title: '내 글' });
    expect(hasRecruitmentDraft(1)).toBe(true);
  });

  it('저장소가 차단돼 있으면 임시저장이 없다고 본다 — 로그아웃을 막지 않는다', () => {
    const storageSpy = vi.spyOn(window, 'localStorage', 'get').mockImplementation(() => {
      throw new Error('localStorage blocked (privacy mode)');
    });
    expect(hasRecruitmentDraft(1)).toBe(false);
    storageSpy.mockRestore();
  });

  it('손상된 값은 null', () => {
    window.localStorage.setItem(storageKey, '{not json');
    expect(loadRecruitmentDraft(owner)).toBeNull();
  });

  // 키만 있으면 통과시키면 배너가 "NaN분 전" 을 띄우고 "이어서 쓰기" 에서 터진다.
  it('키는 있어도 형태가 어긋나면 null', () => {
    const setDraft = (value: unknown) =>
      window.localStorage.setItem(storageKey, JSON.stringify(value));

    setDraft({ values: null, savedAt: 'x' });
    expect(loadRecruitmentDraft(owner)).toBeNull();

    setDraft({ values: { title: '제목' }, savedAt: 'x' });
    expect(loadRecruitmentDraft(owner)).toBeNull();

    setDraft({ values: '제목', savedAt: Date.now() });
    expect(loadRecruitmentDraft(owner)).toBeNull();
  });

  // 읽기가 세대를 바꾸면 [취소] 가 저장본이 있는지 읽는 순간 걸려 있던 자동 저장이 무효가 된다. 저장은 계약을 고정해 둔다.
  it('지움과 대기 저장 무효화만 지움 세대를 바꾸고, 무효화는 저장본을 건드리지 않는다', () => {
    const generationBefore = recruitmentDraftClearGeneration();

    saveRecruitmentDraft(owner, { title: '가을 모집' });
    loadRecruitmentDraft(owner);
    expect(recruitmentDraftClearGeneration()).toBe(generationBefore);

    invalidatePendingRecruitmentDraftSaves();
    const generationAfterInvalidate = recruitmentDraftClearGeneration();
    expect(generationAfterInvalidate).not.toBe(generationBefore);
    expect(loadRecruitmentDraft(owner)?.values.title).toBe('가을 모집');

    clearRecruitmentDraft(owner);
    expect(recruitmentDraftClearGeneration()).not.toBe(generationAfterInvalidate);
  });
});
