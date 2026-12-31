import { formatSemesterLabel } from '@/app/_lib/semesterLabel';

export type SemesterPeriod = { label: string; from: string; to: string };

/** yyyy-MM-dd 에 일수를 더한다. UTC 자정으로 고정해 계산하므로 실행 환경의 시간대·서머타임과 무관하다. */
export function addDaysKst(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

/**
 * today 는 KST yyyy-MM-dd.
 *
 * 학기 경계: 1학기 3/1~8/31, 2학기 9/1~익년 2월 말.
 * 1~2월은 전년도 9월에 시작한 2학기의 끝자락이라 시작 연도가 한 해 뒤로 간다.
 */
export function currentSemesterPeriod(today: string): SemesterPeriod {
  const year = Number(today.slice(0, 4));
  const month = Number(today.slice(5, 7));
  if (month >= 3 && month <= 8) {
    return { label: formatSemesterLabel(year, 1), from: `${year}-03-01`, to: `${year}-08-31` };
  }

  const startYear = month >= 9 ? year : year - 1;
  // Date.UTC(y, 2, 0) 은 "3월 0일" = 2월 말일이다 — 윤년 규칙을 직접 쓰지 않고 달력에 맡긴다.
  const endOfFebruary = new Date(Date.UTC(startYear + 1, 2, 0)).toISOString().slice(0, 10);
  return {
    label: formatSemesterLabel(startYear, 2),
    from: `${startYear}-09-01`,
    to: endOfFebruary,
  };
}

/** today 는 KST yyyy-MM-dd. */
export function previousSemesterPeriod(today: string): SemesterPeriod {
  return currentSemesterPeriod(dayBeforeSemester(today));
}

/** 이번 학기 시작 전날 yyyy-MM-dd. today 는 KST yyyy-MM-dd. */
export function dayBeforeSemester(today: string): string {
  return addDaysKst(currentSemesterPeriod(today).from, -1);
}
