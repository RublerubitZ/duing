import { describe, expect, it } from 'vitest';

import {
  currentSemesterPeriod,
  dayBeforeSemester,
  previousSemesterPeriod,
} from '@/app/_lib/semesterPeriod';

describe('학기 구간 — 1학기 3/1~8/31, 2학기 9/1~익년 2월 말', () => {
  it.each([
    ['2027-02-28', '2026-09-01', '2027-02-28', '2026학년도 2학기', '2026-03-01', '2026-08-31'],
    ['2027-03-01', '2027-03-01', '2027-08-31', '2027학년도 1학기', '2026-09-01', '2027-02-28'],
    ['2027-08-31', '2027-03-01', '2027-08-31', '2027학년도 1학기', '2026-09-01', '2027-02-28'],
    // 2028년은 윤년이라 2학기가 2월 29일에 끝난다.
    ['2027-09-01', '2027-09-01', '2028-02-29', '2027학년도 2학기', '2027-03-01', '2027-08-31'],
  ])(
    '오늘이 %s 이면 이번 학기는 %s~%s(%s), 지난 학기는 %s~%s 이다',
    (today, currentFrom, currentTo, currentLabel, previousFrom, previousTo) => {
      expect(currentSemesterPeriod(today)).toEqual({
        label: currentLabel,
        from: currentFrom,
        to: currentTo,
      });
      expect(previousSemesterPeriod(today)).toMatchObject({ from: previousFrom, to: previousTo });
    },
  );

  it('윤년에는 지난 학기가 2월 29일에 끝난다', () => {
    expect(previousSemesterPeriod('2028-03-05')).toEqual({
      label: '2027학년도 2학기',
      from: '2027-09-01',
      to: '2028-02-29',
    });
  });

  it('이번 학기 시작 전날을 돌려준다', () => {
    expect(dayBeforeSemester('2027-03-01')).toBe('2027-02-28');
  });
});
