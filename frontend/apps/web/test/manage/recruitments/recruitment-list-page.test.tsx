import { render, screen } from '@testing-library/react';
import { describe, it, expect, beforeAll, afterEach, afterAll, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

import RecruitmentsPage from '@/app/manage/clubs/[clubId]/recruitments/page';

const CLUB_ID = 1;
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

function summaryHandler(
  recruitmentId: number,
  overrides: Partial<{ total: number; submitted: number; onHold: number; interviewPending: number; accepted: number }> = {},
) {
  return http.get(`*/leader/recruitments/${recruitmentId}/stats/summary`, () =>
    HttpResponse.json({
      ok: true,
      message: null,
      data: {
        total: overrides.total ?? 0,
        submitted: overrides.submitted ?? 0,
        onHold: overrides.onHold ?? 0,
        interviewPending: overrides.interviewPending ?? 0,
        accepted: overrides.accepted ?? 0,
        rejected: 0,
        capacity: 20,
        ratio: 0,
      },
    }),
  );
}

function recruitmentListHandler(recruitmentRows: unknown[]) {
  return http.get(`*/clubs/${CLUB_ID}/recruitments`, () =>
    HttpResponse.json({ ok: true, message: null, data: recruitmentRows }),
  );
}

// 지난 모집 표가 마감 경로(#1583)를 묻는다 — 기본은 기록 없음.
const server = setupServer(
  http.get(`*/leader/clubs/${CLUB_ID}/recruitments/closed-via`, () =>
    HttpResponse.json({ ok: true, message: null, data: [] }),
  ),
);
beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  // React 19 의 use(thenable) 가 재진입 없이 동기적으로 값을 꺼내가도록 status/value 가
  // 미리 태깅된 thenable 을 전달한다 (server-rendered params 와 동일 모양, 상세 페이지 테스트와 동일).
  // 일반 Promise.resolve 를 넘기면 use 가 한 번 suspend 한 뒤 microtask 가 act 경계를 벗어나
  // jsdom + vitest 환경에서 영구 loading 으로 막힌다.
  const paramsValue = { clubId: String(CLUB_ID) };
  const params = Object.assign(Promise.resolve(paramsValue), {
    status: 'fulfilled' as const,
    value: paramsValue,
  });
  return render(
    <ApiClientProvider client={apiClient}>
      <QueryClientProvider client={queryClient}>
        <RecruitmentsPage params={params} />
      </QueryClientProvider>
    </ApiClientProvider>,
  );
}

describe('RecruitmentsPage', () => {
  it('활성 모집이 없으면 헤더 CTA·Empty State CTA가 보이고 KPI Row는 렌더하지 않는다', async () => {
    server.use(
      recruitmentListHandler([
        {
          id: 9, clubId: CLUB_ID, clubName: '두잉', title: '9기 신입 모집',
          startDate: '2025-09-10', endDate: '2025-09-24', capacity: 18,
          status: 'CLOSED', displayStatus: 'CLOSED', effectivelyOpen: false,
          applicationMode: 'SELF', externalFormUrl: null, useInterview: false, targetRole: 'MEMBER',
        },
      ]),
      summaryHandler(9, { total: 41, accepted: 18 }),
    );
    renderPage();

    expect(await screen.findByText('진행 중인 모집이 없어요')).toBeInTheDocument();
    expect(screen.getAllByRole('link', { name: /새 모집 만들기/ })).toHaveLength(2);
    expect(screen.queryByText('검토 대기')).not.toBeInTheDocument();
    // PastRecruitmentsTable 은 데스크탑 표·모바일 카드를 둘 다 렌더(CSS 로만 토글)하므로
    // jsdom 에선 제목이 2회 등장한다 — 존재 여부만 확인.
    expect((await screen.findAllByText('9기 신입 모집')).length).toBeGreaterThan(0);
  });

  it('활성 모집이 있으면 헤더 CTA를 숨기고 KPI Row와 현재 모집 카드를 렌더한다', async () => {
    server.use(
      recruitmentListHandler([
        {
          id: 10, clubId: CLUB_ID, clubName: '두잉', title: '10기 신입 모집',
          startDate: '2026-09-15', endDate: '2026-09-27', capacity: 20,
          status: 'OPEN', displayStatus: 'OPEN', effectivelyOpen: true,
          applicationMode: 'SELF', externalFormUrl: null, useInterview: true, targetRole: 'MEMBER',
        },
      ]),
      summaryHandler(10, { total: 34, submitted: 5, onHold: 7, interviewPending: 8, accepted: 2 }),
    );
    renderPage();

    expect(await screen.findByRole('link', { name: '10기 신입 모집' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /새 모집 만들기/ })).not.toBeInTheDocument();
    expect(screen.getByText('검토 대기')).toBeInTheDocument();
    expect(await screen.findByText('12')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '지원자 관리' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '면접 관리' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '통계' })).toBeInTheDocument();
  });

  // 만료-OPEN(#894): 마감일은 지났지만 수동 마감 전이라 심사·마감이 남아 있는 구간.
  // 지난 모집으로 떨어뜨리면 마감 버튼을 가진 현재 모집 카드가 렌더되지 않아 마감할 방법이 사라진다.
  it('마감일이 지난 OPEN 모집은 현재 모집으로 두고 심사 중임을 안내한다', async () => {
    server.use(
      recruitmentListHandler([
        {
          id: 11, clubId: CLUB_ID, clubName: '두잉', title: '11기 신입 모집',
          startDate: '2025-03-01', endDate: '2025-03-14', capacity: 20,
          status: 'OPEN', displayStatus: 'CLOSED', effectivelyOpen: false,
          applicationMode: 'SELF', externalFormUrl: null, useInterview: false, targetRole: 'MEMBER',
        },
      ]),
      summaryHandler(11, { total: 12, submitted: 4, onHold: 1 }),
    );
    renderPage();

    // 현재 모집 카드(제목 링크 1회 + 마감 액션)로 렌더된다 — 지난 모집 표는 비어 있다.
    expect(await screen.findByRole('link', { name: '11기 신입 모집' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '모집 마감' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '모집글 편집' })).toBeInTheDocument();
    expect(screen.getByText('아직 마감된 모집이 없어요.')).toBeInTheDocument();
    // 심사가 남아 있음이 KPI(검토 대기 5건)와 안내 문구로 드러난다.
    expect(screen.getByText('검토 대기')).toBeInTheDocument();
    expect(await screen.findByText('5')).toBeInTheDocument();
    expect(screen.getByText(/모집 기간이 끝났지만 아직 마감 전이에요/)).toBeInTheDocument();
    // 칩은 '마감'이라고 단정하지 않는다.
    expect(screen.getByText('기간 종료')).toBeInTheDocument();
    // 캠페인 기간은 끝났으므로 새 모집 CTA 는 그대로 열어둔다(등록 시 자동 마감은 작성 화면이 고지).
    expect(screen.getByRole('link', { name: /새 모집 만들기/ })).toBeInTheDocument();
  });
});
