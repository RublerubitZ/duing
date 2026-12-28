import { describe, expect, it } from 'vitest';

import { createClubEventSchema } from '../src';

const memberEvent = {
  title: '정기공연',
  startAt: '2027-03-10T18:00',
  endAt: '2027-03-10T20:00',
  location: '',
  description: '',
};
const publicEvent = {
  ...memberEvent,
  isPublic: true,
  location: '학생회관 소극장',
  description: '누구나 오세요',
  posterImageUrl: 'https://files.duings.com/event/poster.jpg',
  linkUrl: '',
};

const issuePaths = (value: unknown) => {
  const parsed = createClubEventSchema.safeParse(value);
  return parsed.success ? [] : parsed.error.issues.map((issue) => issue.path.join('.'));
};

describe('동아리 일정 검증 — 공개할 때만 묻는 규칙', () => {
  it('부원 전용 일정은 장소·설명·포스터가 없어도 저장할 수 있다', () => {
    expect(issuePaths(memberEvent)).toEqual([]);
  });

  it('공개 행사는 장소·설명·포스터가 모두 있어야 한다', () => {
    expect(issuePaths({ ...publicEvent, location: ' ', description: '', posterImageUrl: '' })).toEqual([
      'location',
      'description',
      'posterImageUrl',
    ]);
  });

  it('공개 행사의 신청 링크는 비워도 되고, 적으면 http(s) 주소여야 한다', () => {
    expect(issuePaths(publicEvent)).toEqual([]);
    expect(issuePaths({ ...publicEvent, linkUrl: 'https://forms.gle/abc' })).toEqual([]);
    expect(issuePaths({ ...publicEvent, linkUrl: 'forms.gle/abc' })).toEqual(['linkUrl']);
  });

  it('공개를 끄면 화면에 없는 링크 칸의 잘못된 값이 저장을 막지 않는다', () => {
    expect(issuePaths({ ...memberEvent, isPublic: false, linkUrl: 'forms.gle/abc' })).toEqual([]);
  });
});
