import { useMemo } from 'react';
import { useQueries } from '@tanstack/react-query';
import type {
  CalEvent,
  ClubEventCard,
  GlobalEventCard,
  RecruitmentSummary,
} from '@duing/types';

import { adminQueryKeys } from './adminQueryKeys';
import { useApiClient } from './api-context';
import { clubEventKeys } from './clubEventQueryKeys';
import { CALENDAR_STALE_TIME_MS } from './freshness';
import { globalEventKeys } from './globalEventQueryKeys';
import { publicEventKeys } from './publicEventQueryKeys';
import { recruitmentQueryKeys } from './recruitmentQueryKeys';

export type CalendarMonthOptions = {
  /**
   * 비로그인 시 false 로 호출 — 동아리 일정 조회 skip.
   * 401 을 isError 로 잡지 않게 하기 위함.
   */
  isAuthenticated: boolean;
  /**
   * 총동연(ADMIN) 이면 내 동아리 묶음 조회 대신 전 동아리 집계 1건으로 대체한다. 두 경로는 배타 —
   * ADMIN 이 어느 동아리의 멤버이더라도 그 결과는 집계 응답의 부분집합이라 요청만 늘어난다.
   *
   * <p>role 은 호출자가 판정해 주입한다(`isAuthenticated` 와 같은 패턴) — packages/hooks 가
   * auth 에 묶이지 않게 하기 위함이다.
   */
  isAdmin: boolean;
  /** mapper 3 개를 호출자에서 주입 — packages/hooks 가 apps/web 의 _lib 를 import 하지 않도록. */
  mappers: {
    toGlobal: (item: GlobalEventCard) => CalEvent;
    toRecruitment: (item: RecruitmentSummary) => CalEvent | null;
    /** club 은 출처 표시에 필요한 두 필드만 받는다 — 묶음·집계 응답의 clubId·clubName 에서 채운다. */
    toClubEvent: (item: ClubEventCard, club: { clubId: number; clubName: string }) => CalEvent;
  };
};

export type CalendarMonthResult = {
  events: CalEvent[];
  isLoading: boolean;
  isError: boolean;
  perDomain: {
    globalEventsError: boolean;
    recruitmentsError: boolean;
    clubEventsError: boolean;
  };
};

/**
 * "YYYY-MM-DD" + N days → "YYYY-MM-DD".
 * 월/년 경계 안전. UTC midnight 으로 파싱해 timezone 영향 없음.
 *
 * Upcoming 목록의 다일 이벤트 기간 표시 (`startDate + (span - 1)`) 등 호출자에서도 활용.
 */
export function addDaysIso(iso: string, days: number): string {
  const base = new Date(`${iso}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + days);
  return base.toISOString().slice(0, 10);
}

/** "YYYY-MM" → 그 달의 1일·말일. UTC 파싱이라 타임존 영향 없음. */
export function monthBounds(yearMonth: string): { from: string; to: string } {
  const first = new Date(`${yearMonth}-01T00:00:00Z`);
  const lastDay = new Date(
    Date.UTC(first.getUTCFullYear(), first.getUTCMonth() + 1, 0),
  ).getUTCDate();
  return { from: `${yearMonth}-01`, to: `${yearMonth}-${String(lastDay).padStart(2, '0')}` };
}

// 캘린더 격자(42칸)는 앞 달을 최대 6일, 다음 달을 최대 14일(일요일에 시작하는 28일짜리 2월) 함께 그린다.
const GRID_DAYS_BEFORE_MONTH = 6;
const GRID_DAYS_AFTER_MONTH = 14;

const dayNumber = (iso: string): number => Date.parse(`${iso}T00:00:00Z`) / 86_400_000;

/**
 * [fromIso, toIso] 구간이 걸치는 "YYYY-MM" 목록.
 *
 * <p>30일 창은 최대 **3개** 달에 걸친다 — 2월이 28·29일이라 1월 말에는 2월이 통째로 들어간다
 * (2027-01-31 + 30일 = 2027-03-02). "이번 달 + 다음 달" 고정은 그 구간에서 누락을 만든다.
 */
export function monthsInRange(fromIso: string, toIso: string): string[] {
  const lastMonth = toIso.slice(0, 7);
  const months: string[] = [];
  let cursor = `${fromIso.slice(0, 7)}-01`;
  // 창 길이가 30일이라 실제로는 3회 이하지만, 잘못된 입력에서 무한 루프가 나지 않도록 상한을 둔다.
  for (let guard = 0; guard < 24; guard += 1) {
    const month = cursor.slice(0, 7);
    months.push(month);
    if (month >= lastMonth) break;
    const next = new Date(`${cursor}T00:00:00Z`);
    // day 를 1 로 함께 지정 — 31일에서 setUTCMonth 만 쓰면 다음 달을 건너뛴다.
    next.setUTCMonth(next.getUTCMonth() + 1, 1);
    cursor = next.toISOString().slice(0, 10);
  }
  return months;
}

/**
 * 여러 달을 한 번에 조회해 CalEvent 로 병합한다.
 *
 * <p>월 개수가 가변이라 훅을 반복 호출할 수 없으므로(Hooks 규칙) 목록을 인자로 받아 내부에서
 * useQueries 로 처리한다. 쿼리 키는 월 단위로 유지해 캘린더 그리드 조회와 캐시가 겹치게 한다.
 *
 * <p>반환은 **월별 결과가 아니라 병합된 평탄 배열**이다. 병합에 들어가는 것(mapper 적용, 다일 행사
 * fan-out, 달 경계 중복 제거)은 "월 단위로 쪼개 조회했다"는 전송 사정이지 도메인 규칙이 아니다.
 * 창·필터·정렬·limit 같은 도메인 규칙은 소비처가 갖는다(apps/web 의 buildUpcoming).
 * 정렬은 보장하지 않는다.
 */
export function useCalendarMonthsQuery(
  yearMonths: string[],
  options: CalendarMonthOptions,
): CalendarMonthResult {
  const client = useApiClient();
  const { isAuthenticated, isAdmin, mappers } = options;

  const monthsKey = yearMonths.join(',');
  const ranges = useMemo(
    // 빈 배열이면 ''.split(',') 가 [''] 이 되어 Invalid Date 로 만든 엉터리 범위를 요청하게 된다.
    () =>
      monthsKey === ''
        ? []
        : monthsKey.split(',').map((yearMonth) => ({ yearMonth, ...monthBounds(yearMonth) })),
    [monthsKey],
  );

  // 내 동아리 묶음 경로를 쓰는 조건 — ADMIN 은 전 동아리 집계로 대체한다.
  const usesMyClubEvents = isAuthenticated && !isAdmin;

  // 캘린더 축은 CALENDAR_STALE_TIME_MS(freshness.ts)로 계층화한다 — 마감일·일정은 초 단위로
  // 바뀌지 않고, 관측자가 그리드·Upcoming·단독 훅 여럿이라 같은 키의 staleTime 을 반드시 공유한다.
  const globalEventQueries = useQueries({
    queries: ranges.map((range) => ({
      queryKey: globalEventKeys.publicList({ from: range.from, to: range.to }),
      queryFn: () => client.globalEvents.list({ from: range.from, to: range.to }),
      staleTime: CALENDAR_STALE_TIME_MS,
    })),
  });

  const recruitmentQueries = useQueries({
    queries: ranges.map((range) => ({
      queryKey: recruitmentQueryKeys.calendar(range.yearMonth),
      queryFn: () => client.recruitments.calendar(range.yearMonth),
      staleTime: CALENDAR_STALE_TIME_MS,
    })),
  });

  // 학생 경로 — 회원인 동아리 일정을 서버가 묶어 주므로 동아리 수와 무관하게 월당 1건.
  // 응답에 출처 동아리가 실려 있어 내 동아리 목록을 따로 조회하지 않는다.
  const clubEventQueries = useQueries({
    queries: (usesMyClubEvents ? ranges : []).map((range) => ({
      queryKey: clubEventKeys.mine({ from: range.from, to: range.to }),
      queryFn: async (): Promise<CalEvent[]> => {
        const items = await client.clubEvents.listMine({ from: range.from, to: range.to });
        return items.map((item) =>
          mappers.toClubEvent(item, { clubId: item.clubId, clubName: item.clubName }),
        );
      },
      staleTime: CALENDAR_STALE_TIME_MS,
    })),
  });

  // 총동연 경로 — 월당 1건. 학생 경로와 배타이므로 둘 중 하나만 쿼리를 만든다.
  const adminClubEventQueries = useQueries({
    queries: (isAdmin ? ranges : []).map((range) => ({
      queryKey: adminQueryKeys.clubEventsList({ from: range.from, to: range.to }),
      queryFn: async (): Promise<CalEvent[]> => {
        const items = await client.admin.clubEvents.list({ from: range.from, to: range.to });
        return items.map((item) =>
          mappers.toClubEvent(item, { clubId: item.clubId, clubName: item.clubName }),
        );
      },
    })),
  });

  // 공개 행사 — 로그인과 무관하게 모두에게. 총동연은 위 집계에 이미 들어 있어 부르지 않는다.
  // 곁들이는 조회라 오류 판정(아래)에는 넣지 않는다 — 실패하면 빈 목록이고 원래 일정은 그대로 보인다.
  // 로딩에는 넣는다 — 빼면 받는 동안 "일정이 없어요" 가 떴다가 채워진다.
  const publicEventQueries = useQueries({
    queries: (isAdmin ? [] : ranges).map((range) => ({
      queryKey: publicEventKeys.list({ from: range.from, to: range.to }),
      queryFn: () => client.publicEvents.list({ from: range.from, to: range.to }),
      staleTime: CALENDAR_STALE_TIME_MS,
    })),
  });

  // useQueries 반환 배열은 매 렌더 새 참조라 배열 자체를 의존성으로 두면 병합이 매번 다시 돈다.
  // 실제로 결과가 바뀐 시점(dataUpdatedAt)만 신호로 삼되, **무엇을 조회 중인지도 함께** 담는다 —
  // 여러 달을 병렬로 받으면 캐시 타임스탬프가 같은 ms 로 겹칠 수 있고, 그때 월 목록이 빠져 있으면
  // 달을 바꿔도 시그니처가 동일해 이전 달 결과가 그대로 남는다.
  const dataSignature = [
    monthsKey,
    ...[
      ...globalEventQueries,
      ...recruitmentQueries,
      ...clubEventQueries,
      ...adminClubEventQueries,
      ...publicEventQueries,
    ].map((query) => query.dataUpdatedAt),
  ].join('|');

  const events = useMemo<CalEvent[]>(() => {
    const firstRange = ranges[0];
    const lastRange = ranges.at(-1);
    if (!firstRange || !lastRange) return [];

    // 달 경계를 걸친 일정은 두 달 응답에 모두 담긴다. **fan-out 전에** 원본 단위로 먼저 접는다 —
    // 펼친 뒤에 접으면 두 응답의 기간이 다를 때(그 사이 누가 수정) 옛 버전이 만든 뒤쪽 날짜가
    // 유령으로 남아 같은 셀에 일정이 두 번 그려진다.
    const originals = new Map<string, CalEvent>();
    const addOriginal = (event: CalEvent) => originals.set(event.id, event);
    for (const query of globalEventQueries) {
      for (const item of query.data ?? []) addOriginal(mappers.toGlobal(item));
    }
    for (const query of recruitmentQueries) {
      for (const item of query.data ?? []) {
        const mapped = mappers.toRecruitment(item);
        if (mapped) addOriginal(mapped);
      }
    }
    // 내 동아리 일정보다 먼저 넣는다 — 같은 행사(id)는 뒤에 온 부원 쪽이 남아 링크도 부원 화면으로 간다.
    for (const query of publicEventQueries) {
      for (const item of query.data ?? []) {
        addOriginal({ ...mappers.toClubEvent(item, item), opensPublicPage: true });
      }
    }
    for (const query of [...clubEventQueries, ...adminClubEventQueries]) {
      query.data?.forEach(addOriginal);
    }

    // 다일 일정(예: 박람회 6/9~6/15)은 시작일~종료일 사이 모든 셀에 노출되어야 한다.
    // mapper 는 단일 CalEvent 를 반환하므로 여기서 day 단위로 fan-out 한다. 반복은 격자가 그리는 날짜로
    // 묶는다 — 종료 연도를 9999 로 잘못 적은 공개 행사 하나가 모두의 캘린더를 멈추지 않게.
    // span 은 첫 날에만 set — 그리드가 multi-day pill 을 그릴 때 활용 (선택 사항).
    const firstDay = dayNumber(firstRange.from) - GRID_DAYS_BEFORE_MONTH;
    const lastDay = dayNumber(lastRange.to) + GRID_DAYS_AFTER_MONTH;
    const fannedOut: CalEvent[] = [];
    for (const original of originals.values()) {
      const startDay = dayNumber(original.date);
      const totalSpan = original.span ?? 1;
      const endOffset = Math.min(totalSpan, lastDay - startDay + 1);
      for (let dayOffset = Math.max(0, firstDay - startDay); dayOffset < endOffset; dayOffset++) {
        fannedOut.push({
          ...original,
          id: `${original.id}-d${dayOffset}`,
          date: addDaysIso(original.date, dayOffset),
          span: dayOffset === 0 ? totalSpan : undefined,
        });
      }
    }
    return fannedOut;
    // eslint-disable-next-line react-hooks/exhaustive-deps -- 쿼리 배열 대신 내용 시그니처로 비교한다.
  }, [dataSignature, mappers]);

  // 동아리 일정 로딩·오류는 두 경로를 함께 본다 — ADMIN 경로를 빼면 집계를 받는 동안 isLoading 이
  // false 라 "일정이 없어요" 가 떴다가 채워지고, 실패해도 오류 배너가 뜨지 않는다.
  // 공개 행사는 로딩에만 더한다(이유는 위 publicEventQueries 주석).
  const clubEventsLoading =
    clubEventQueries.some((query) => query.isLoading)
    || adminClubEventQueries.some((query) => query.isLoading);

  const clubEventsError =
    clubEventQueries.some((query) => query.isError)
    || adminClubEventQueries.some((query) => query.isError);

  const isLoading =
    globalEventQueries.some((query) => query.isLoading)
    || recruitmentQueries.some((query) => query.isLoading)
    || clubEventsLoading
    || publicEventQueries.some((query) => query.isLoading);

  const isError =
    globalEventQueries.some((query) => query.isError)
    || recruitmentQueries.some((query) => query.isError)
    || clubEventsError;

  return {
    events,
    isLoading,
    isError,
    perDomain: {
      globalEventsError: globalEventQueries.some((query) => query.isError),
      recruitmentsError: recruitmentQueries.some((query) => query.isError),
      clubEventsError,
    },
  };
}

/**
 * 단일 달 조회 — 기존 호출처(캘린더 그리드) 호환용 래퍼.
 *
 * <p>options.from/to 는 monthBounds(yearMonth) 와 같은 값이라 내부에서 다시 유도한다
 * (쿼리 키가 달라지지 않는다).
 */
export function useCalendarMonthQuery(
  yearMonth: string,
  options: CalendarMonthOptions,
): CalendarMonthResult {
  const yearMonths = useMemo(() => [yearMonth], [yearMonth]);
  return useCalendarMonthsQuery(yearMonths, options);
}
