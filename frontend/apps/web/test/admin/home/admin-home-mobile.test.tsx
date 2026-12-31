import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type {
  AdminClubSummary,
  AdminFacilityBookingSummary,
  AdminFederationInquirySummary,
  AdminPendingCounts,
  AdminPromotionRequestSummary,
  AdminRecruitmentListItem,
  AdminReportSummary,
  AdminSuccessionSummary,
} from '@duing/types';

import { AdminTriageQueueCard } from '@/app/admin/_components/home/AdminTriageQueueCard';
import { AdminTriageTiles } from '@/app/admin/_components/home/AdminTriageTiles';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** 총동연 대시보드의 모바일(768px 미만) 모양 — 대기가 있는 칸만 크게, 0건은 한 줄로 접고, 대기열은 한 줄 링크다. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

/* 지금 = KST 2026-12-29(화) 12:00. 값의 모양은 백엔드 목록 응답(ReportSummaryResponse 등)과 같다. */
const REPORT: AdminReportSummary = {
  id: 2, targetType: 'CLUB', targetId: 12, targetLabel: '코드브루', reasonCode: 'FRAUD', status: 'PENDING', createdAt: '2026-12-20T03:00:00Z',
};
const INQUIRY: AdminFederationInquirySummary = {
  id: 3, title: '동아리방 문의', status: 'RECEIVED', authorName: '한도윤', authorStudentId: '20230001', createdAt: '2026-12-28T03:00:00Z', answeredAt: null,
};
const BOOKING: AdminFacilityBookingSummary = {
  bookingId: 4, clubId: 34, clubName: '들꽃', facilityId: 1, roomName: '커뮤니티룸(1)', date: '2027-01-05', startTime: '10:00', endTime: '12:00',
  status: 'PENDING', purpose: '정기 모임', createdAt: '2026-12-27T03:00:00Z', conflictSuspected: false, partiallyMatched: false,
};
const RECRUITMENT: AdminRecruitmentListItem = {
  recruitmentId: 5, clubId: 35, clubName: '새벽별', title: '겨울 모집', applicationMode: 'SELF', status: 'OPEN', displayStatus: 'OPEN',
  applicantCount: 6, startDate: '2026-12-01', endDate: '2027-01-10', closedAt: null, updatedAt: '2026-12-01T03:00:00Z',
  pendingApplicationCount: 5, oldestPendingSubmittedAt: '2026-12-10T03:00:00Z', operatorsLastActiveAt: '2026-12-28T03:00:00Z', autoClose: null,
};
const PROMOTION: AdminPromotionRequestSummary = {
  id: 6, club: { id: 22, name: '두잉코드' }, requester: { id: 41, name: '박도현' }, title: '겨울 정기 공연', status: 'PENDING', createdAt: '2026-12-26T03:00:00Z',
};
const SUCCESSION: AdminSuccessionSummary = {
  id: 7, clubId: 34, clubName: '들꽃', requester: { id: 51, name: '이부회' }, status: 'PENDING', createdAt: '2026-12-25T03:00:00Z',
};
const PENDING_CLUB: AdminClubSummary = {
  id: 61, name: '달빛러너', category: 'SPORTS', division: null, college: null, logoUrl: null, status: 'PENDING_APPROVAL', tags: [],
  leaderId: null, leaderName: null, leaderStudentId: null, centralClub: false, facilitySecuredTimeTarget: false, rejectionReason: null,
  statusChangedAt: null, statusChangedByName: null, pendingSince: '2026-12-24T03:00:00Z', undecidedApplicationCount: null, pendingJoinRequestCount: null,
};
const INACTIVE_CLUB: AdminClubSummary = {
  ...PENDING_CLUB, id: 71, name: '쉬는 동아리', status: 'INACTIVE', statusChangedAt: '2026-12-23T03:00:00Z', statusChangedByName: '총동연 관리자',
  pendingSince: null, undecidedApplicationCount: 3, pendingJoinRequestCount: 0,
};

type Area = 'report' | 'inquiry' | 'facility' | 'recruitment' | 'promotion' | 'succession' | 'clubApproval' | 'inactiveClub';
const ALL_AREAS: readonly Area[] = ['report', 'inquiry', 'facility', 'recruitment', 'promotion', 'succession', 'clubApproval', 'inactiveClub'];
/** 대기가 한 건씩 있는 영역 — 목록과 건수를 함께 정해 서버가 내지 않는 조합이 생기지 않게 한다. */
let waitingAreas: readonly Area[] = [];
const rowsOf = <Row,>(area: Area, row: Row): Row[] => (waitingAreas.includes(area) ? [row] : []);
const countOf = (area: Area) => rowsOf(area, area).length;
const pendingCounts = (): AdminPendingCounts => ({
  clubApproval: countOf('clubApproval'),
  facilityBooking: countOf('facility'),
  inquiryUnanswered: countOf('inquiry'),
  promotionRequest: countOf('promotion'),
  reportUnresolved: countOf('report'),
  leaderSuccession: countOf('succession'),
  stalePendingRecruitment: countOf('recruitment'),
  inactiveClubPending: countOf('inactiveClub'),
  totalPendingCount: waitingAreas.length,
});
const pageOf = (rows: unknown[]) =>
  json({ content: rows, page: 0, size: 100, totalElements: rows.length, totalPages: Math.ceil(rows.length / 100), hasNext: false });
const statusOf = (request: Request) => new URL(request.url).searchParams.get('status');

let isDesktop = false;
const widthListeners = new Set<() => void>();
const server = setupServer(
  http.get('*/admin/pending-counts', () => json(pendingCounts())),
  http.get('*/admin/reports', () => pageOf(rowsOf('report', REPORT))),
  http.get('*/admin/federation/inquiries', ({ request }) => pageOf(statusOf(request) === 'RECEIVED' ? rowsOf('inquiry', INQUIRY) : [])),
  http.get('*/admin/facility-bookings', ({ request }) => pageOf(statusOf(request) === 'PENDING' ? rowsOf('facility', BOOKING) : [])),
  http.get('*/admin/recruitments', () => json(rowsOf('recruitment', RECRUITMENT))),
  http.get('*/admin/promotion-requests', () => pageOf(rowsOf('promotion', PROMOTION))),
  http.get('*/admin/leader-succession-requests', () => pageOf(rowsOf('succession', SUCCESSION))),
  http.get('*/admin/clubs', ({ request }) =>
    pageOf(statusOf(request) === 'INACTIVE' ? rowsOf('inactiveClub', INACTIVE_CLUB) : rowsOf('clubApproval', PENDING_CLUB)),
  ),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
  waitingAreas = ['report', 'facility', 'clubApproval'];
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const renderHome = (children: ReactNode) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>{children}</ApiClientProvider>
    </QueryClientProvider>,
  );
  return queryClient;
};
const resizeTo = (desktop: boolean) => {
  isDesktop = desktop;
  act(() => widthListeners.forEach((notify) => notify()));
};
const linkHrefs = () => screen.queryAllByRole('link').map((link) => link.getAttribute('href'));
const QUIET_FIVE = '1:1 문의 미답변, 미처리 지원 모집, 홍보 요청, 회장 승계, 운영 중단 미결은 대기 없음';

describe('총동연 대시보드 대기 칸 — 모바일', () => {
  it('대기가 있는 칸만 남기고, 0건 칸은 한 줄로 접어 누르면 목록 링크가 펼쳐진다', async () => {
    const user = userEvent.setup();
    renderHome(<AdminTriageTiles />);

    const quietButton = await screen.findByRole('button', { name: QUIET_FIVE });
    expect(linkHrefs()).toEqual(['/admin/reports?status=PENDING', '/admin/facility-bookings?tab=review', '/admin/clubs']);
    expect(await screen.findByText('가장 오래된 건 9일')).toBeInTheDocument();
    expect(quietButton).toHaveAttribute('aria-expanded', 'false');

    await user.click(quietButton);
    expect(quietButton).toHaveAttribute('aria-expanded', 'true');
    expect(linkHrefs().slice(3)).toEqual([
      '/admin/inquiries?status=RECEIVED',
      '/admin/recruitments?status=OPEN&sort=STALE',
      '/admin/promotion-requests?status=PENDING',
      '/admin/leader-succession?status=PENDING',
      '/admin/clubs?status=INACTIVE_PENDING',
    ]);
    screen.getAllByRole('link').forEach((link) => expect(link).toHaveClass('min-h-11'));

    await user.click(quietButton);
    expect(linkHrefs()).toHaveLength(3);
  });

  it('홀수 개면 마지막 칸이 한 줄을 다 쓴다', async () => {
    renderHome(<AdminTriageTiles />);
    await screen.findByRole('button', { name: QUIET_FIVE });
    // jsdom 은 CSS 를 그리지 않는다 — 몇 번째 칸인지는 브라우저가 고르므로 모든 칸이 같은 규칙을 갖는지만 본다.
    screen.getAllByRole('listitem').forEach((tile) => expect(tile).toHaveClass('max-md:last:odd:col-span-2'));
  });

  it('접힌 이름의 마지막 글자에 받침이 없으면 "는"을 붙인다', async () => {
    waitingAreas = ALL_AREAS.filter((area) => area !== 'succession');
    renderHome(<AdminTriageTiles />);
    expect(await screen.findByRole('button', { name: '회장 승계는 대기 없음' })).toBeInTheDocument();
  });

  it('모두 0건이면 "대기 중인 일이 없어요"와 접힌 줄만 둔다', async () => {
    waitingAreas = [];
    renderHome(<AdminTriageTiles />);
    expect(await screen.findByText('대기 중인 일이 없어요')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /^신고 미처리, .*운영 중단 미결은 대기 없음$/ })).toBeInTheDocument();
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('0건이 없으면 접힌 줄이 없다', async () => {
    waitingAreas = ALL_AREAS;
    renderHome(<AdminTriageTiles />);
    await waitFor(() => expect(screen.getAllByText('1건')).toHaveLength(8));
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('건수를 받는 중이면 0건으로 접지 않고 여덟 칸을 모두 그린다', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/admin/pending-counts', async () => {
        await held;
        return json(pendingCounts());
      }),
    );
    renderHome(<AdminTriageTiles />);
    expect(await screen.findByText('가장 오래된 건 9일')).toBeInTheDocument(); // 목록은 왔고 건수만 기다린다
    expect(screen.getAllByRole('link')).toHaveLength(8);
    expect(screen.queryByRole('button')).toBeNull();

    release();
    expect(await screen.findByRole('button', { name: QUIET_FIVE })).toBeInTheDocument();
  });

  it('건수를 받지 못하면 접지 않고 여덟 칸을 모두 그린다', async () => {
    server.use(http.get('*/admin/pending-counts', () => HttpResponse.json({ ok: false, message: '주입한 실패', data: null }, { status: 403 })));
    const queryClient = renderHome(<AdminTriageTiles />);
    await waitFor(() => expect(queryClient.getQueryCache().getAll().some((query) => query.state.status === 'error')).toBe(true));
    expect(await screen.findByText('가장 오래된 건 9일')).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(8);
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('데스크탑은 0건 칸까지 여덟 칸 그대로이고, 좁히면 접힌다', async () => {
    isDesktop = true;
    renderHome(<AdminTriageTiles />);
    expect(await screen.findAllByText('0건')).toHaveLength(5);
    expect(screen.getAllByRole('link')).toHaveLength(8);
    expect(screen.queryByRole('button')).toBeNull();

    resizeTo(false);
    expect(screen.getByRole('button', { name: QUIET_FIVE })).toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(3);
  });
});

describe('총동연 대시보드 처리 대기열 — 모바일', () => {
  it('줄은 접히지 않는 링크 하나이고, 처리 문구는 이름에만 남기고 화살표를 보인다', async () => {
    renderHome(<AdminTriageQueueCard />);

    const reportRow = await screen.findByRole('link', { name: /코드브루.*9일신고 검토$/ });
    expect(reportRow).toHaveAttribute('href', '/admin/reports/2');
    expect(reportRow).toHaveClass('min-h-11', 'max-md:flex-nowrap');
    expect(within(reportRow).getByText('신고 검토')).toHaveClass('max-md:sr-only');
    expect(within(reportRow).getByText('신고')).toHaveClass('max-md:text-xs');
    expect(reportRow.querySelector('svg')).toHaveClass('md:hidden');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });
});
