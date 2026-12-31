/**
 * 회비 감사 콘솔의 전역 기간 상태 — 프리셋 환산과 목록 화면 주소 동기화를 함께 소유한다.
 *
 * <p>프리셋(최근 30일·이번 학기 …)을 from/to 로 바꾸는 일은 전적으로 프론트 몫이다 —
 * 서버에 학기 개념을 심지 않기로 했다(스펙 §7.0). 학기 경계는 app/_lib/semesterPeriod 가 계산한다.
 *
 * <p>주소에 싣는 것은 기간·필터·정렬·페이지뿐이다. **동아리명 검색어는 싣지 않는다** —
 * 주소에 들어가는 순간 방문 기록·referrer·페이지뷰 이벤트로 새어나간다(관리자 콘솔 규약).
 */

import { todayKstDateString } from '@duing/hooks/datetime';

import { addDaysKst, currentSemesterPeriod, previousSemesterPeriod } from '@/app/_lib/semesterPeriod';

import type { AdminFeeClubSort, AdminFeePeriodParams, AdminFeeUsageFilter } from '@duing/types';

export const FEE_PERIOD_PRESETS = [
  'SEMESTER',
  'PREV_SEMESTER',
  'YEAR',
  'LAST_30D',
  'LAST_90D',
  'ALL',
  'CUSTOM',
] as const;

export type FeePeriodPreset = (typeof FEE_PERIOD_PRESETS)[number];

/** 주소에 기간이 없을 때의 기간 — 주소에서 생략하는 값도 이것이다. */
export const DEFAULT_FEE_PERIOD: FeePeriodPreset = 'SEMESTER';

/** from/to 는 CUSTOM 일 때만 의미가 있다 — 나머지 프리셋은 조회 시점의 오늘을 기준으로 매번 환산한다. */
export type FeePeriodValue = { preset: FeePeriodPreset; from?: string; to?: string };

export const FEE_PERIOD_LABEL: Record<FeePeriodPreset, string> = {
  SEMESTER: '이번 학기',
  PREV_SEMESTER: '지난 학기',
  YEAR: '올해',
  LAST_30D: '최근 30일',
  LAST_90D: '최근 90일',
  ALL: '전체',
  CUSTOM: '직접 선택',
};

const KST_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** 프리셋을 서버가 이해하는 from/to 로 환산한다. now 를 주입하면 결정적으로 테스트할 수 있다. */
export function resolvePeriodParams(
  value: FeePeriodValue,
  now: Date = new Date(),
): AdminFeePeriodParams {
  const today = todayKstDateString(now);
  switch (value.preset) {
    case 'SEMESTER':
      // 끝을 싣지 않는다 — 미리 발행한 다음 학기 청구가 발행하자마자 안 보이게 된다.
      return { from: currentSemesterPeriod(today).from };
    case 'PREV_SEMESTER': {
      // label 은 조회 파라미터가 아니라 뺀다 — 그대로 넘기면 서버 요청과 쿼리 키에 실린다.
      const { from, to } = previousSemesterPeriod(today);
      return { from, to };
    }
    case 'YEAR': {
      // 오늘로 자르지 않는다 — 올해 안에 시작하지만 아직 오지 않은 청구(미리 발행한 것·연 회비)가 빠진다.
      const year = today.slice(0, 4);
      return { from: `${year}-01-01`, to: `${year}-12-31` };
    }
    case 'LAST_30D':
      return { from: addDaysKst(today, -30), to: today };
    case 'LAST_90D':
      return { from: addDaysKst(today, -90), to: today };
    case 'ALL':
      return {};
    case 'CUSTOM':
      // 한쪽만 고른 상태도 유효한 조회다 — 서버가 열린 구간으로 받는다.
      return { from: value.from, to: value.to };
  }
}

/** 화면에 적는 실제 조회 구간. 구간이 없으면(전체·날짜를 비운 직접 선택) null 이다. */
export function periodCaption(value: FeePeriodValue, now?: Date): string | null {
  const params = resolvePeriodParams(value, now);
  const from = params.from?.replaceAll('-', '.');
  const to = params.to?.replaceAll('-', '.');
  if (from && to) return `${from} ~ ${to}`;
  if (from) return `${from}부터`;
  return to ? `${to}까지` : null;
}

/** 날짜를 하나도 싣지 않는 구간 — 전체이거나 날짜를 비운 직접 선택. */
export function isAllPeriod(params: AdminFeePeriodParams): boolean {
  return params.from === undefined && params.to === undefined;
}

/** useSearchParams 의 ReadonlyURLSearchParams 와 URLSearchParams 를 함께 받기 위한 최소 형태. */
type ParamReader = { get(key: string): string | null };

/** 손으로 고친 주소가 조회를 깨뜨리지 않도록 알 수 없는 값은 기본값으로 떨어뜨린다. */
export function readPeriodValue(params: ParamReader): FeePeriodValue {
  const raw = params.get('period');
  const preset = FEE_PERIOD_PRESETS.find((candidate) => candidate === raw) ?? DEFAULT_FEE_PERIOD;
  if (preset !== 'CUSTOM') return { preset };
  // 날짜 형식이 아닌 값은 그대로 서버로 보내지 않는다 — 주소는 아무나 고칠 수 있는 입력이다.
  return { preset, from: readDate(params.get('from')), to: readDate(params.get('to')) };
}

function readDate(raw: string | null): string | undefined {
  return raw !== null && KST_DATE_PATTERN.test(raw) ? raw : undefined;
}

/**
 * 기본 프리셋(주소에 기간이 없을 때 복원되는 값)만 주소에서 뺀다 — 기본 상태의 주소가
 * 지저분해지지 않게 한다. 목록과 상세의 기본값이 같아 생략 기준도 같다.
 */
export function writePeriodParams(params: URLSearchParams, value: FeePeriodValue): void {
  if (value.preset === DEFAULT_FEE_PERIOD) return;
  params.set('period', value.preset);
  if (value.preset !== 'CUSTOM') return;
  if (value.from !== undefined) params.set('from', value.from);
  if (value.to !== undefined) params.set('to', value.to);
}

export type FeesQueryState = {
  period: FeePeriodValue;
  usage?: AdminFeeUsageFilter;
  sort: AdminFeeClubSort;
  page: number;
};

const USAGE_FILTERS: readonly AdminFeeUsageFilter[] = ['USING', 'NOT_USING'];
const CLUB_SORTS: readonly AdminFeeClubSort[] = [
  'OUTSTANDING',
  'BILLED',
  'COLLECTED',
  'RECENT_PAYMENT',
  'NAME',
];
export const DEFAULT_FEE_CLUB_SORT: AdminFeeClubSort = 'OUTSTANDING';

/** 주소창은 사람이 읽고 고치는 자리라 페이지를 1부터 센다. 내부 페이지 번호는 0부터다. */
const FIRST_PAGE_IN_URL = 1;

export function readFeesQuery(params: ParamReader): FeesQueryState {
  const rawUsage = params.get('usage');
  const rawSort = params.get('sort');
  return {
    period: readPeriodValue(params),
    usage: USAGE_FILTERS.find((candidate) => candidate === rawUsage),
    sort: CLUB_SORTS.find((candidate) => candidate === rawSort) ?? DEFAULT_FEE_CLUB_SORT,
    page: readPage(params.get('page')),
  };
}

/** 정수가 아니거나 1 미만이면 첫 페이지로 본다. */
function readPage(raw: string | null): number {
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < FIRST_PAGE_IN_URL) return 0;
  return parsed - FIRST_PAGE_IN_URL;
}

/** 목록과 상세를 오갈 때 물려주는 주소 — 기간만 싣는다. 필터·정렬·쪽은 목록만의 값이다. */
export function buildPeriodQuery(period: FeePeriodValue): string {
  return buildFeesQuery({ period, sort: DEFAULT_FEE_CLUB_SORT, page: 0 });
}

export function buildFeesQuery(state: FeesQueryState): string {
  const params = new URLSearchParams();
  writePeriodParams(params, state.period);
  if (state.usage !== undefined) params.set('usage', state.usage);
  if (state.sort !== DEFAULT_FEE_CLUB_SORT) params.set('sort', state.sort);
  if (state.page > 0) params.set('page', String(state.page + FIRST_PAGE_IN_URL));
  const query = params.toString();
  return query.length > 0 ? `?${query}` : '';
}
