import { describe, expect, it } from 'vitest';

import { availabilityNoticeText } from '@/components/interview/shareText';

describe('availabilityNoticeText — 단체방에 붙일 가능 시간 안내문', () => {
  it('동아리·라운드 이름과 마감, 고르는 곳을 적는다', () => {
    expect(availabilityNoticeText({ clubName: '코드브루', roundTitle: '1차 면접', deadline: '2027-01-03T18:00:00' })).toBe(
      '[코드브루] 1차 면접에서 되는 시간을 골라 주세요.\n' +
        '마감 1월 3일 (일) 18:00\n' +
        '두잉에 로그인해 마이페이지 > 지원현황에서 고를 수 있습니다.',
    );
  });

  it('동아리 이름을 모르면 대괄호째 뺀다', () => {
    const text = availabilityNoticeText({ clubName: null, roundTitle: '1차 면접', deadline: '2026-12-31T09:05:00' });
    expect(text.split('\n').slice(0, 2)).toEqual(['1차 면접에서 되는 시간을 골라 주세요.', '마감 12월 31일 (목) 09:05']);
  });
});
