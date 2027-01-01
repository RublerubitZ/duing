import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import type { ManagedClub } from '@duing/types';

const nav = vi.hoisted(() => ({ pathname: '', search: '' }));
vi.mock('next/navigation', () => ({
  usePathname: () => nav.pathname,
  useSearchParams: () => new URLSearchParams(nav.search),
}));

const mockRecruitmentDetail = vi.fn(() => ({ data: undefined }) as { data: unknown });
const mockClubRecruitments = vi.fn(() => ({ data: undefined }) as { data: unknown });
const mockJoinRequests = vi.fn((_clubId: number, _status: string): { isSuccess: boolean; data?: unknown[] } => ({ isSuccess: false }));
const mockCandidates = vi.fn((_recruitmentId: number, _includeUndecided: boolean): { isSuccess: boolean; data?: unknown[] } => ({ isSuccess: false }));
vi.mock('@duing/hooks', () => ({
  useRecruitmentDetailQuery: () => mockRecruitmentDetail(),
  useClubRecruitmentsQuery: () => mockClubRecruitments(),
  useManagedClubsQuery: () => ({ data: undefined }),
  useClubFacilityBookingsQuery: () => ({ data: undefined, isError: false }),
  useUnreadCountQuery: () => ({ data: undefined }),
  useJoinRequestsQuery: (clubId: number, status: string) => mockJoinRequests(clubId, status),
  useInterviewRoundCandidatesQuery: (recruitmentId: number, includeUndecided: boolean) => mockCandidates(recruitmentId, includeUndecided),
  useClubFeeSummaryQuery: () => ({ isSuccess: true, data: { billCount: 5, outstanding: 88000, overdueCount: 5 } }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { resolveConsoleRoute } from '@/app/_lib/consoleRoutes';
import { ManageMobileHeader } from '@/app/manage/_components/ManageMobileHeader';
import { MANAGE_ROUTES } from '@/app/manage/_lib/manageRoutes';

const CLUB: ManagedClub = {
  clubId: 1,
  clubName: 'AI 동아리',
  logoUrl: null,
  myRole: 'LEADER',
  centralClub: true,
  activeRecruitmentCount: 1,
};
const CLUB_PATH = '/manage/clubs/1';
const OPEN_RECRUITMENT = { id: 10, status: 'OPEN', applicationMode: 'SELF', useInterview: true };

function renderAt(pathname: string, search = '') {
  nav.pathname = pathname;
  nav.search = search;
  render(<ManageMobileHeader club={CLUB} onOpenMenu={() => undefined} />);
}
const tabLabels = (navName: string) =>
  within(screen.getByRole('navigation', { name: navName }))
    .getAllByRole('link')
    .map((tab) => tab.textContent);
const backHref = () => screen.getByRole('link', { name: '뒤로' }).getAttribute('href');

beforeEach(() => {
  mockRecruitmentDetail.mockReturnValue({ data: undefined });
  mockClubRecruitments.mockReturnValue({ data: undefined });
  mockJoinRequests.mockReset().mockReturnValue({ isSuccess: false });
  mockCandidates.mockReset().mockReturnValue({ isSuccess: false });
});

describe('ManageMobileHeader — 이동 탭', () => {
  it('진행 중 모집이 있으면 모집 묶음의 네 화면을 모두 둔다', () => {
    mockClubRecruitments.mockReturnValue({ data: [OPEN_RECRUITMENT] });
    renderAt(`${CLUB_PATH}/recruitments`);
    expect(tabLabels('모집 화면 이동')).toEqual(['모집', '지원자', '면접', '통계']);
    expect(screen.getByRole('link', { name: '모집' })).toHaveAttribute('aria-current', 'page');
  });

  it('지금 열 수 없는 화면은 뺀다', () => {
    renderAt(`${CLUB_PATH}/recruitments`);
    expect(tabLabels('모집 화면 이동')).toEqual(['모집', '지원자']);
  });

  it('면접을 쓰지 않는 모집을 보는 중이면 면접만 뺀다', () => {
    mockRecruitmentDetail.mockReturnValue({ data: { ...OPEN_RECRUITMENT, useInterview: false } });
    renderAt(`${CLUB_PATH}/recruitments/10/applicants`);
    expect(tabLabels('모집 화면 이동')).toEqual(['모집', '지원자', '통계']);
  });

  it('새 창으로 여는 공지·일정은 탭에 넣지 않는다', () => {
    renderAt(`${CLUB_PATH}/members/requests`);
    expect(tabLabels('운영 화면 이동')).toEqual(['부원', '가입 요청', '회비', '시설 예약', '활동 피드']);
    expect(screen.getByRole('link', { name: '가입 요청' })).toHaveAttribute('aria-current', 'page');
  });

  it.each([CLUB_PATH, `${CLUB_PATH}/info`, `${CLUB_PATH}/recruitments/10`])('%s 에는 탭 줄이 없다', (pathname) => {
    renderAt(pathname);
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });
});

describe('ManageMobileHeader — 뒤로', () => {
  it('메뉴로도 가는 하위 화면은 탭과 함께 뒤로를 둔다', () => {
    renderAt(`${CLUB_PATH}/recruitments/10/stats`);
    expect(backHref()).toBe(`${CLUB_PATH}/recruitments/10`);
  });

  it('지원자 상세의 뒤로는 목록 필터를 유지하고 검색어(q)는 싣지 않는다', () => {
    renderAt(`${CLUB_PATH}/recruitments/10/applicants/21`, 'status=HOLD&q=20240001&sort=latest');
    expect(backHref()).toBe(`${CLUB_PATH}/recruitments/10/applicants?status=HOLD&sort=latest`);
  });

  it.each(['', 'q=20240001'])('유지할 필터가 없으면 물음표를 붙이지 않는다(쿼리 "%s")', (search) => {
    renderAt(`${CLUB_PATH}/recruitments/10/applicants/21`, search);
    expect(backHref()).toBe(`${CLUB_PATH}/recruitments/10/applicants`);
  });

  it('다른 상세에는 쿼리를 붙이지 않는다', () => {
    renderAt(`${CLUB_PATH}/recruitments/10`, 'tab=info');
    expect(backHref()).toBe(`${CLUB_PATH}/recruitments`);
  });
});

describe('ManageMobileHeader — 가입 요청 요약', () => {
  const summary = () => screen.queryByText(/승인을 기다리는 사람/);

  it('대기 중인 요청 수를 큰 제목 아래에 보여준다', () => {
    mockJoinRequests.mockReturnValue({ isSuccess: true, data: [{}, {}] });
    renderAt(`${CLUB_PATH}/members/requests`);
    expect(summary()).toHaveTextContent('승인을 기다리는 사람 2명');
    expect(mockJoinRequests).toHaveBeenCalledWith(1, 'PENDING');
  });

  it('대기가 없으면 없다고 알린다', () => {
    mockJoinRequests.mockReturnValue({ isSuccess: true, data: [] });
    renderAt(`${CLUB_PATH}/members/requests`);
    expect(summary()).toHaveTextContent('승인을 기다리는 사람이 없어요');
  });

  it('불러오지 못했으면 이전 목록이 남아 있어도 인원을 말하지 않는다', () => {
    mockJoinRequests.mockReturnValue({ isSuccess: false, data: [{}, {}] });
    renderAt(`${CLUB_PATH}/members/requests`);
    expect(summary()).not.toBeInTheDocument();
  });

  it('다른 화면에서는 조회하지 않는다', () => {
    renderAt(`${CLUB_PATH}/members`);
    expect(mockJoinRequests).not.toHaveBeenCalled();
  });
});

describe('ManageMobileHeader — 면접 관리', () => {
  const INTERVIEW = `${CLUB_PATH}/recruitments/10/interview`;
  const stubMobile = () => vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
  const summary = () => screen.queryByText(/면접을 기다리는/);
  afterEach(() => vi.unstubAllGlobals());

  it('대기열과 같은 조건으로 기다리는 사람 수를 보여주고, 새 라운드로 가는 버튼을 둔다', () => {
    stubMobile();
    mockCandidates.mockReturnValue({ isSuccess: true, data: [{}, {}] });
    renderAt(INTERVIEW);
    expect(summary()).toHaveTextContent('면접을 기다리는 사람 2명');
    expect(mockCandidates).toHaveBeenCalledWith(10, false);
    expect(screen.getByRole('link', { name: '새 라운드' })).toHaveAttribute('href', `${INTERVIEW}/rounds/new`);
  });

  it('모집 번호가 숫자가 아니면 조회하지도, 새 라운드로 보내지도 않는다', () => {
    stubMobile();
    mockCandidates.mockClear();
    renderAt(INTERVIEW.replace('/10/', '/12abc/'));
    expect(mockCandidates).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: '새 라운드' })).not.toBeInTheDocument();
  });

  it('기다리는 사람이 없으면 없다고, 불러오지 못했으면 아무 말도 하지 않는다', () => {
    stubMobile();
    mockCandidates.mockReturnValue({ isSuccess: true, data: [] });
    renderAt(INTERVIEW);
    expect(summary()).toHaveTextContent('면접을 기다리는 사람이 없어요');
    cleanup();
    mockCandidates.mockReturnValue({ isSuccess: false, data: [{}] });
    renderAt(INTERVIEW);
    expect(summary()).not.toBeInTheDocument();
  });

  it('데스크탑과 하위 화면에서는 조회하지 않는다', () => {
    renderAt(INTERVIEW);
    cleanup();
    stubMobile();
    renderAt(`${INTERVIEW}/rounds/new`);
    renderAt(`${INTERVIEW}/rounds/30`);
    expect(mockCandidates).not.toHaveBeenCalled();
    expect(screen.queryByRole('link', { name: '새 라운드' })).not.toBeInTheDocument();
  });
});

it('회비 요약은 회비 관리에만 붙고, 하위 화면인 영수증에는 붙지 않는다', () => {
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener: () => {}, removeEventListener: () => {} }));
  try {
    renderAt(`${CLUB_PATH}/fees`);
    expect(screen.getByText('전체 기간 · 연체 5건 · 남은 금액 88,000원')).toBeInTheDocument();
    cleanup();
    renderAt(`${CLUB_PATH}/fees/1/receipt`);
    expect(screen.queryByText(/남은 금액/)).not.toBeInTheDocument();
  } finally {
    vi.unstubAllGlobals();
  }
});

it('큰 제목을 두는 화면은 모두 메뉴로 갈 수 있는 화면이다', () => {
  // 지원현황은 모집을 고르기 전 '지원자' 메뉴의 도착 화면이라 모집을 보는 중의 메뉴와 나눠 모은다.
  mockClubRecruitments.mockReturnValue({ data: [OPEN_RECRUITMENT] });
  const expanded = MANAGE_ROUTES.map((route) => route.path.replace('[clubId]', '1').replace('[recruitmentId]', '10')).filter(
    (pathname) => !pathname.includes('[') && resolveConsoleRoute(MANAGE_ROUTES, pathname)?.expanded,
  );
  for (const pathname of expanded) {
    nav.pathname = pathname;
    const { unmount } = render(<ManageMobileHeader club={CLUB} onOpenMenu={() => undefined} />);
    const current = screen.queryByRole('navigation')
      ? within(screen.getByRole('navigation'))
          .getAllByRole('link')
          .find((tab) => tab.getAttribute('aria-current') === 'page')
          ?.getAttribute('href')
      : pathname;
    expect(current, pathname).toBe(pathname);
    unmount();
  }
});
