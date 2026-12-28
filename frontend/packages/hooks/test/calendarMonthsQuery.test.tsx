import { renderHook, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type { ReactNode } from 'react';
import { describe, expect, it } from 'vitest';
import type {
  AdminClubEventCard,
  CalEvent,
  ClubEventCard,
  GlobalEventCard,
  MyClubSummary,
  PublicClubEventCard,
} from '@duing/types';

import { ApiClientProvider } from '../src/api-context';
import { monthBounds, useCalendarMonthsQuery } from '../src/calendarMonth';
import { globalEventKeys } from '../src/globalEventQueryKeys';
import { recruitmentQueryKeys } from '../src/recruitmentQueryKeys';

const spanOf = ({ startAt, endAt }: { startAt: string; endAt: string }): number =>
  (Date.parse(`${endAt.slice(0, 10)}T00:00:00Z`) - Date.parse(`${startAt.slice(0, 10)}T00:00:00Z`)) / 86_400_000 + 1;

// mapper 는 소비처(apps/web)가 주입한다 — 테스트에서는 최소 구현으로 대체한다.
const mappers = {
  toGlobal: (item: GlobalEventCard): CalEvent => ({
    id: `g-${item.id}`,
    date: item.startAt.slice(0, 10),
    kind: 'system',
    sourceType: 'global',
    sourceId: item.id,
    title: item.title,
    time: item.startAt.slice(11, 16),
    place: item.location ?? '',
    club: null,
    accent: 'warm',
    span: spanOf(item),
  }),
  toRecruitment: (): CalEvent | null => null,
  toClubEvent: (item: ClubEventCard, club: { clubId: number; clubName: string }): CalEvent => ({
    id: `c-${item.id}`,
    date: item.startAt.slice(0, 10),
    kind: 'event',
    sourceType: 'clubEvent',
    sourceId: item.id,
    sourceClubId: club.clubId,
    title: `일정 ${item.id}`,
    time: '10:00',
    place: '',
    club: club.clubName,
    accent: 'sage',
    span: spanOf(item),
  }),
};

function makeGlobalEvent(id: number, startAt: string): GlobalEventCard {
  return {
    id,
    title: `행사 ${id}`,
    startAt,
    endAt: startAt,
    location: '학생회관',
    category: 'FESTIVAL',
    coverImageUrl: null,
  };
}

type ApiClient = Parameters<typeof ApiClientProvider>[0]['client'];

// 실제 클라이언트는 수십 개 도메인을 갖지만 이 훅이 부르는 것만 스텁한다.
function asApiClient(stub: object): ApiClient {
  return stub as unknown as ApiClient;
}

// 캐시를 미리 시드하므로 queryFn 은 호출되지 않는다 — Provider 를 채우기 위한 최소 스텁.
const apiClientStub = asApiClient({
  globalEvents: { list: async () => [] },
  recruitments: { calendar: async () => [] },
  clubEvents: { list: async () => [], listMine: async () => [] },
  publicEvents: { list: async () => [] },
});

const TWO_MONTHS = ['2026-08', '2026-09'];

/** 두 달치 글로벌·모집 캐시를 미리 채운다 — 동아리 일정 경로만 남겨 로딩·요청 수를 관찰한다. */
function seedNonClubDomains(client: QueryClient) {
  for (const month of TWO_MONTHS) {
    const { from, to } = monthBounds(month);
    client.setQueryData(globalEventKeys.publicList({ from, to }), []);
    client.setQueryData(recruitmentQueryKeys.calendar(month), []);
  }
}

/**
 * 도메인별 호출 횟수를 세는 스텁. 동아리 일정 응답은 조회 창의 월로 id 를 만들어
 * 달마다 다른 일정이 오게 한다(같은 id 는 병합 단계에서 접혀 개수 검증이 무의미해진다).
 * 내 동아리 묶음 응답은 서버처럼 회원인 동아리마다 일정 1건을 담는다.
 */
function makeCallCountingClient(myClubs: MyClubSummary[], adminListFails = false, mineListFails = false) {
  const callCounts = { adminClubEvents: 0, clubEvents: 0, mineClubEvents: 0, myClubs: 0, publicEvents: 0 };
  const monthNumber = (params: { from?: string }): number => Number(params.from?.slice(5, 7) ?? 0);
  const apiClient = asApiClient({
    globalEvents: { list: async () => [] },
    recruitments: { calendar: async () => [] },
    users: {
      myClubs: async (): Promise<MyClubSummary[]> => {
        callCounts.myClubs += 1;
        return myClubs;
      },
    },
    clubEvents: {
      list: async (clubId: number, params: { from?: string }): Promise<ClubEventCard[]> => {
        callCounts.clubEvents += 1;
        return [
          {
            id: clubId * 100 + monthNumber(params),
            title: '동아리 정기모임',
            startAt: '2026-08-10T10:00:00',
            endAt: '2026-08-10T12:00:00',
            location: '동방',
          },
        ];
      },
      listMine: async (params: { from?: string }): Promise<AdminClubEventCard[]> => {
        callCounts.mineClubEvents += 1;
        if (mineListFails) throw new Error('내 동아리 일정 조회 실패');
        return myClubs.map((club) => ({
          id: club.clubId * 100 + monthNumber(params),
          clubId: club.clubId,
          clubName: club.clubName,
          title: '동아리 정기모임',
          startAt: '2026-08-10T10:00:00',
          endAt: '2026-08-10T12:00:00',
          location: '동방',
        }));
      },
    },
    publicEvents: {
      list: async (): Promise<PublicClubEventCard[]> => {
        callCounts.publicEvents += 1;
        return [];
      },
    },
    admin: {
      clubEvents: {
        list: async (params: { from?: string }): Promise<AdminClubEventCard[]> => {
          callCounts.adminClubEvents += 1;
          if (adminListFails) throw new Error('전 동아리 일정 조회 실패');
          return [
            {
              id: monthNumber(params),
              clubId: 42,
              clubName: '다른 동아리',
              title: '전체 회의',
              startAt: '2026-08-20T18:00:00',
              endAt: '2026-08-20T20:00:00',
              location: '학생회관',
            },
          ];
        },
      },
    },
  });
  return { apiClient, callCounts };
}

const myClub: MyClubSummary = {
  clubId: 7,
  clubName: '내 동아리',
  logoUrl: null,
  status: 'ACTIVE',
  myRole: 'MEMBER',
  activeRecruitmentCount: 0,
  joinedAt: '2026-03-01T00:00:00',
};

function makeMyClubs(count: number): MyClubSummary[] {
  return Array.from({ length: count }, (_, index) => ({
    ...myClub,
    clubId: myClub.clubId + index,
    clubName: `내 동아리 ${index + 1}`,
  }));
}

function makeWrapper(client: QueryClient, apiClient: ApiClient = apiClientStub) {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <ApiClientProvider client={apiClient}>
        <QueryClientProvider client={client}>{children}</QueryClientProvider>
      </ApiClientProvider>
    );
  };
}

function renderWithClient(client: QueryClient, yearMonths: string[]) {
  const wrapper = makeWrapper(client);
  return renderHook(
    ({ months }: { months: string[] }) =>
      useCalendarMonthsQuery(months, { isAuthenticated: false, isAdmin: false, mappers }),
    { wrapper, initialProps: { months: yearMonths } },
  );
}

describe('useCalendarMonthsQuery', () => {
  it('캐시 타임스탬프가 같아도 월 목록이 바뀌면 결과가 갱신된다', () => {
    // 여러 달을 병렬로 받으면 캐시가 같은 ms 에 채워질 수 있다. 그때 시그니처에 월 목록이 없으면
    // 달을 바꿔도 useMemo 가 스킵돼 이전 달 결과가 그대로 남는다(적대적 리뷰에서 검출).
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const sameTimestamp = 1_700_000_000_000;

    client.setQueryData(
      globalEventKeys.publicList({ from: '2026-08-01', to: '2026-08-31' }),
      [makeGlobalEvent(1, '2026-08-10T10:00:00')],
      { updatedAt: sameTimestamp },
    );
    client.setQueryData(
      globalEventKeys.publicList({ from: '2026-09-01', to: '2026-09-30' }),
      [makeGlobalEvent(2, '2026-09-10T10:00:00')],
      { updatedAt: sameTimestamp },
    );
    client.setQueryData(recruitmentQueryKeys.calendar('2026-08'), [], { updatedAt: sameTimestamp });
    client.setQueryData(recruitmentQueryKeys.calendar('2026-09'), [], { updatedAt: sameTimestamp });

    const { result, rerender } = renderWithClient(client, ['2026-08']);
    expect(result.current.events.map((event) => event.sourceId)).toEqual([1]);

    rerender({ months: ['2026-09'] });

    expect(result.current.events.map((event) => event.sourceId)).toEqual([2]);
  });

  it('빈 월 목록이면 쿼리를 만들지 않는다', () => {
    // ''.split(',') 은 [''] 이라 방어가 없으면 Invalid Date 로 만든 엉터리 범위를 요청한다.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    const { result } = renderWithClient(client, []);

    expect(result.current.events).toEqual([]);
    expect(result.current.isLoading).toBe(false);
    // 캐시에 달력 조회가 하나도 안 만들어져야 한다.
    const calendarHashes = client
      .getQueryCache()
      .getAll()
      .map((query) => query.queryHash)
      .filter((hash) => hash.includes('global-events') || hash.includes('recruitments'));
    expect(calendarHashes).toEqual([]);
  });

  it('두 달 캐시의 기간이 서로 달라도 유령 엔트리가 남지 않는다', () => {
    // 두 달의 staleTime 창은 독립적이라, 그 사이 관리자가 기간을 줄이면 한쪽 캐시만 옛 버전이다.
    // fan-out 뒤에 접으면 옛 버전이 만든 뒤쪽 날짜가 유령으로 남아 같은 셀에 두 번 그려진다.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    // 8월 캐시 = 옛 버전(8/30~9/2, 4일) / 9월 캐시 = 수정 후(9/1~9/2, 2일)
    const staleVersion = { ...makeGlobalEvent(9, '2026-08-30T10:00:00'), endAt: '2026-09-02T10:00:00' };
    const freshVersion = { ...makeGlobalEvent(9, '2026-09-01T10:00:00'), endAt: '2026-09-02T10:00:00' };

    client.setQueryData(globalEventKeys.publicList({ from: '2026-08-01', to: '2026-08-31' }), [staleVersion], { updatedAt: 1_000 });
    client.setQueryData(globalEventKeys.publicList({ from: '2026-09-01', to: '2026-09-30' }), [freshVersion], { updatedAt: 2_000 });
    client.setQueryData(recruitmentQueryKeys.calendar('2026-08'), []);
    client.setQueryData(recruitmentQueryKeys.calendar('2026-09'), []);

    const wrapper = makeWrapper(client);
    const { result } = renderHook(
      () =>
        useCalendarMonthsQuery(['2026-08', '2026-09'], {
          isAuthenticated: false,
          isAdmin: false,
          mappers,
        }),
      { wrapper },
    );

    // 한 버전만 살아남아야 한다 — 같은 날짜가 두 번 나오면 안 된다.
    const dates = result.current.events.map((event) => event.date);
    expect(new Set(dates).size).toBe(dates.length);
  });

  it('ADMIN 세션은 전 동아리 집계를 월당 1회만 부르고 동아리 일정 조회는 하지 않는다', async () => {
    // 총동연 분기를 "전 동아리 루프" 로 되돌리는 변경을 막는 잠금이다 —
    // 동아리 수만큼 요청이 나가면 이 카운트가 즉시 깨진다.
    const adminQueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    seedNonClubDomains(adminQueryClient);
    // ADMIN 이 어느 동아리의 멤버이더라도 동아리별 경로는 타지 않아야 한다.
    const adminSession = makeCallCountingClient([myClub]);

    const adminRender = renderHook(
      () =>
        useCalendarMonthsQuery(TWO_MONTHS, { isAuthenticated: true, isAdmin: true, mappers }),
      { wrapper: makeWrapper(adminQueryClient, adminSession.apiClient) },
    );

    // 집계를 받는 동안 isLoading 이 false 면 "일정이 없어요" 가 떴다가 채워진다 — 집계도 로딩에 포함된다.
    expect(adminRender.result.current.isLoading).toBe(true);
    await waitFor(() => expect(adminRender.result.current.isLoading).toBe(false));

    expect(adminSession.callCounts.adminClubEvents).toBe(TWO_MONTHS.length);
    expect(adminSession.callCounts.mineClubEvents).toBe(0);
    expect(adminSession.callCounts.clubEvents).toBe(0);
    expect(adminSession.callCounts.myClubs).toBe(0);
    expect(adminSession.callCounts.publicEvents).toBe(0);
    expect(adminRender.result.current.events.map((event) => event.club)).toEqual([
      '다른 동아리',
      '다른 동아리',
    ]);
  });

  it.each([0, 1, 5])(
    '학생 세션은 동아리 %i개여도 달마다 묶음 조회 1건만 보낸다',
    async (clubCount) => {
      // 동아리 × 달 만큼 요청하던 경로로 되돌리는 변경을 막는 잠금이다 — 내 동아리 목록도 조회하지 않는다.
      const studentQueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      seedNonClubDomains(studentQueryClient);
      const studentClubs = makeMyClubs(clubCount);
      const studentSession = makeCallCountingClient(studentClubs);

      const studentRender = renderHook(
        () =>
          useCalendarMonthsQuery(TWO_MONTHS, { isAuthenticated: true, isAdmin: false, mappers }),
        { wrapper: makeWrapper(studentQueryClient, studentSession.apiClient) },
      );

      await waitFor(() => expect(studentRender.result.current.isLoading).toBe(false));

      expect(studentSession.callCounts.mineClubEvents).toBe(TWO_MONTHS.length);
      expect(studentSession.callCounts.clubEvents).toBe(0);
      expect(studentSession.callCounts.myClubs).toBe(0);
      expect(studentSession.callCounts.adminClubEvents).toBe(0);
      // 출처 동아리는 응답의 clubName 으로 채워진다(달마다 동아리 수만큼).
      expect(studentRender.result.current.events.map((event) => event.club).sort()).toEqual(
        studentClubs.flatMap((club) => [club.clubName, club.clubName]).sort(),
      );
    },
  );

  it('비로그인 세션은 동아리 일정을 조회하지 않는다', async () => {
    const guestQueryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    seedNonClubDomains(guestQueryClient);
    const guestSession = makeCallCountingClient([myClub]);

    const guestRender = renderHook(
      () =>
        useCalendarMonthsQuery(TWO_MONTHS, { isAuthenticated: false, isAdmin: false, mappers }),
      { wrapper: makeWrapper(guestQueryClient, guestSession.apiClient) },
    );

    await waitFor(() => expect(guestRender.result.current.isLoading).toBe(false));

    expect(guestSession.callCounts).toEqual({
      adminClubEvents: 0,
      clubEvents: 0,
      mineClubEvents: 0,
      myClubs: 0,
      // 공개 행사는 로그인과 무관하게 달마다 1건이다.
      publicEvents: TWO_MONTHS.length,
    });
  });

  it('ADMIN 집계 조회가 실패하면 오류로 집계된다', async () => {
    // 집계를 오류 판정에서 빼면 "일부 일정을 불러오지 못했습니다" 배너가 뜨지 않는다.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    seedNonClubDomains(client);
    const { apiClient } = makeCallCountingClient([], true);

    const { result } = renderHook(
      () => useCalendarMonthsQuery(TWO_MONTHS, { isAuthenticated: true, isAdmin: true, mappers }),
      { wrapper: makeWrapper(client, apiClient) },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.perDomain.clubEventsError).toBe(true);
  });

  it('학생 묶음 조회가 실패하면 동아리 일정 오류로 집계된다', async () => {
    // 묶음 조회를 오류 판정에서 빼면 "일부 일정을 불러오지 못했습니다" 배너가 뜨지 않는다.
    const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    seedNonClubDomains(client);
    const { apiClient } = makeCallCountingClient([myClub], false, true);

    const { result } = renderHook(
      () => useCalendarMonthsQuery(TWO_MONTHS, { isAuthenticated: true, isAdmin: false, mappers }),
      { wrapper: makeWrapper(client, apiClient) },
    );

    await waitFor(() => expect(result.current.isError).toBe(true));
    expect(result.current.perDomain.clubEventsError).toBe(true);
    // 글로벌·모집은 캐시가 채워져 있어 실패 원인이 동아리 일정 하나로 좁혀져야 한다.
    expect(result.current.perDomain.globalEventsError).toBe(false);
    expect(result.current.perDomain.recruitmentsError).toBe(false);
    expect(result.current.isLoading).toBe(false);
  });

  describe('공개 행사', () => {
    const publicEvent = (id: number): PublicClubEventCard => ({
      id, clubId: 7, clubName: '내 동아리', clubLogoUrl: null, clubLogoThumbnailUrl: null, title: `공개 행사 ${id}`,
      startAt: '2026-08-10T10:00:00', endAt: '2026-08-10T12:00:00', location: '소극장', posterImageUrl: 'https://files.duings.com/event/a.jpg',
    });
    const mine: AdminClubEventCard = {
      id: 1, clubId: 7, clubName: '내 동아리', title: '정기공연', startAt: '2026-08-10T10:00:00', endAt: '2026-08-10T12:00:00', location: '소극장',
    };
    const renderCalendar = (
      publicList: () => Promise<PublicClubEventCard[]>,
      isAuthenticated: boolean,
      { mineEvents = [mine], months = ['2026-08'] }: { mineEvents?: AdminClubEventCard[]; months?: string[] } = {},
    ) => {
      const apiClient = asApiClient({
        globalEvents: { list: async () => [] },
        recruitments: { calendar: async () => [] },
        clubEvents: { listMine: async () => mineEvents },
        publicEvents: { list: publicList },
      });
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      return renderHook(
        () => useCalendarMonthsQuery(months, { isAuthenticated, isAdmin: false, mappers }),
        { wrapper: makeWrapper(queryClient, apiClient) },
      );
    };

    it('로그인하지 않아도 보이고, 원본은 공개 상세로 간다', async () => {
      const { result } = renderCalendar(async () => [publicEvent(2)], false);
      await waitFor(() => expect(result.current.events).toHaveLength(1));
      expect(result.current.events[0]).toMatchObject({ id: 'c-2-d0', opensPublicPage: true });
    });

    it('다른 일정보다 늦게 와도 화면에 더해진다', async () => {
      let sendPublicEvents = (_events: PublicClubEventCard[]): void => {};
      const { result } = renderCalendar(() => new Promise((resolve) => { sendPublicEvents = resolve; }), true);
      await waitFor(() => expect(result.current.events.map(({ id }) => id)).toEqual(['c-1-d0']));
      sendPublicEvents([publicEvent(2)]);
      await waitFor(() => expect(result.current.events.map(({ id }) => id).sort()).toEqual(['c-1-d0', 'c-2-d0']));
    });

    it('공개 행사만 아직 오지 않았으면 불러오는 중이다', async () => {
      // 로딩에서 빼면 다른 일정이 없는 달에 "일정이 없어요" 가 떴다가 채워진다.
      const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
      seedNonClubDomains(queryClient);
      let sendPublicEvents = (_events: PublicClubEventCard[]): void => {};
      const apiClient = asApiClient({
        publicEvents: { list: () => new Promise<PublicClubEventCard[]>((resolve) => { sendPublicEvents = resolve; }) },
      });
      const { result } = renderHook(
        () => useCalendarMonthsQuery(['2026-08'], { isAuthenticated: false, isAdmin: false, mappers }),
        { wrapper: makeWrapper(queryClient, apiClient) },
      );

      expect(result.current.events).toEqual([]);
      expect(result.current.isLoading).toBe(true);
      sendPublicEvents([publicEvent(2)]);
      await waitFor(() => expect(result.current.isLoading).toBe(false));
      expect(result.current.events.map(({ id }) => id)).toEqual(['c-2-d0']);
    });

    it('내 동아리 일정과 같은 행사는 하나만 남기고 부원 쪽을 남긴다', async () => {
      const { result } = renderCalendar(async () => [publicEvent(1), publicEvent(2)], true);
      // 공개 조회만 먼저 도착해도 두 건이다 — 부원 쪽까지 합쳐진 뒤를 본다.
      await waitFor(() => {
        expect(result.current.events).toHaveLength(2);
        expect(result.current.events.find(({ id }) => id === 'c-1-d0')?.opensPublicPage).toBeUndefined();
      });
    });

    it('조회가 실패해도 오류 배너를 띄우지 않고 나머지 일정은 그대로다', async () => {
      let publicCalls = 0;
      const { result } = renderCalendar(async () => {
        publicCalls += 1;
        throw new Error('공개 행사 조회 실패');
      }, true);
      await waitFor(() => expect(result.current.events.map(({ id }) => id)).toEqual(['c-1-d0']));
      expect(publicCalls).toBe(1);
      expect(result.current.isError).toBe(false);
      expect(result.current.isLoading).toBe(false);
    });

    describe('여러 날 일정', () => {
      const period = (startAt: string, endAt: string) => ({ startAt: `${startAt}T18:00:00`, endAt: `${endAt}T20:00:00` });
      const datesOf = (events: CalEvent[]) => events.map(({ date }) => date);

      it('열리는 날마다 한 칸씩 나오고 기간은 첫 날에만 붙는다', async () => {
        const { result } = renderCalendar(async () => [{ ...publicEvent(2), ...period('2026-08-10', '2026-08-12') }], false);
        await waitFor(() => expect(datesOf(result.current.events)).toEqual(['2026-08-10', '2026-08-11', '2026-08-12']));
        expect(result.current.events.map(({ span }) => span)).toEqual([3, undefined, undefined]);
        expect(result.current.events.every(({ opensPublicPage }) => opensPublicPage)).toBe(true);
      });

      it('내 동아리 일정과 겹치면 날마다 부원 쪽 하나만 남는다', async () => {
        const threeDays = period('2026-08-10', '2026-08-12');
        const { result } = renderCalendar(async () => [{ ...publicEvent(1), ...threeDays }], true, { mineEvents: [{ ...mine, ...threeDays }] });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(datesOf(result.current.events)).toEqual(['2026-08-10', '2026-08-11', '2026-08-12']);
        expect(result.current.events.some(({ opensPublicPage }) => opensPublicPage)).toBe(false);
      });

      it('달을 걸치면 두 달을 함께 조회해도 날마다 하나다', async () => {
        const { result } = renderCalendar(async () => [{ ...publicEvent(2), ...period('2026-08-30', '2026-09-02') }], false, { months: TWO_MONTHS });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        expect(datesOf(result.current.events)).toEqual(['2026-08-30', '2026-08-31', '2026-09-01', '2026-09-02']);
      });

      it.each([
        // 2026년 8월 격자는 7/26 부터, 2월 격자는 3/14 까지 그린다 — 앞뒤로 가장 많이 나가는 달이다.
        ['전달에 시작한 일정은 격자의 앞 달 칸부터', '2026-08', ['2026-07-20', '2026-08-02'], ['2026-07-26', '2026-08-02'], 8],
        ['다음 달에 끝나는 일정은 격자의 다음 달 칸까지', '2026-02', ['2026-02-27', '2026-03-20'], ['2026-02-27', '2026-03-14'], 16],
        ['종료 연도를 9999 로 적은 일정도 격자까지만', '2026-02', ['2026-02-27', '9999-12-31'], ['2026-02-27', '2026-03-14'], 16],
        ['시작 연도를 0002 로 적은 일정도 격자부터만', '2026-08', ['0002-08-01', '2026-08-02'], ['2026-07-26', '2026-08-02'], 8],
      ] as const)('%s 나온다', async (_label, month, [startAt, endAt], [firstDate, lastDate], count) => {
        const { result } = renderCalendar(async () => [{ ...publicEvent(2), ...period(startAt, endAt) }], false, { months: [month] });
        await waitFor(() => expect(result.current.isLoading).toBe(false));
        const dates = datesOf(result.current.events);
        expect([dates[0], dates.at(-1), dates.length]).toEqual([firstDate, lastDate, count]);
      });
    });
  });
});
