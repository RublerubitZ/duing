import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockUsePathname = vi.fn();
vi.mock('next/navigation', () => ({
  usePathname: () => mockUsePathname(),
}));

// 선택된 모집의 지원 방식(applicationMode)만 나브 판정에 쓴다 — 도메인 훅 하나만 갈아끼워
// 로딩(모드 미확인)·자체 폼·외부 폼 세 갈래를 직접 태운다.
const mockRecruitmentDetail = vi.fn(() => ({ data: undefined }) as { data: unknown });
// 모집 컨텍스트가 없을 때 통계가 진행 중 모집으로 떨어지는 판정에 클럽 모집 목록을 쓴다.
const mockClubRecruitments = vi.fn(() => ({ data: undefined }) as { data: unknown });
// 시설 예약 메뉴는 중앙동아리 여부와(비중앙이면) 예약 기록으로 정한다.
const mockManagedClubs = vi.fn(() => ({ data: undefined }) as { data: unknown });
const mockFacilityBookings = vi.fn(
  (_clubId: number | undefined) => ({ data: undefined, isError: false }) as { data: unknown; isError: boolean },
);
vi.mock('@duing/hooks', () => ({
  useRecruitmentDetailQuery: () => mockRecruitmentDetail(),
  useClubRecruitmentsQuery: () => mockClubRecruitments(),
  useManagedClubsQuery: () => mockManagedClubs(),
  useClubFacilityBookingsQuery: (clubId: number | undefined) => mockFacilityBookings(clubId),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { ManageNav } from '@/app/manage/_components/ManageNav';

// 사이드바의 "지원자"·"통계"는 본래 항상 비활성 placeholder 였다.
// 모집 하위 페이지를 보는 중일 때만 해당 모집 컨텍스트로 가는 활성 링크가 되도록 개선했다.
// 외부 폼 모집은 지원서·통계를 쓰지 않으므로 다시 비활성 안내로 돌아간다(스펙 §5.1).
// 지원자는 여기서 한 걸음 더 나가 모집 미선택 시 클럽 단위 진입 라우트로 열어둔다(아카이브 스펙 §3).

const CLUB_ID = 1;
const RECRUITMENT_ID = 10;

beforeEach(() => {
  mockRecruitmentDetail.mockReturnValue({ data: undefined });
  mockClubRecruitments.mockReturnValue({ data: undefined });
  mockManagedClubs.mockReturnValue({ data: undefined });
  mockFacilityBookings.mockReset();
  mockFacilityBookings.mockReturnValue({ data: undefined, isError: false });
});

describe('ManageNav — 지원자/통계 컨텍스트 활성화', () => {
  it('모집 컨텍스트가 없어도 진행 중 자체 폼 모집이 있으면 통계가 그 모집으로 가는 링크가 된다', () => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}/recruitments`);
    mockClubRecruitments.mockReturnValue({
      data: [
        { id: 3, status: 'CLOSED', applicationMode: 'SELF' },
        { id: RECRUITMENT_ID, status: 'OPEN', applicationMode: 'SELF' },
      ],
    });
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.getByRole('link', { name: '통계' })).toHaveAttribute(
      'href',
      `/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}/stats`,
    );
    expect(screen.queryByText('모집을 먼저 선택하세요')).not.toBeInTheDocument();
  });

  it('진행 중 모집이 외부 폼뿐이면 통계는 비활성 안내로 남는다', () => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}/recruitments`);
    mockClubRecruitments.mockReturnValue({
      data: [{ id: RECRUITMENT_ID, status: 'OPEN', applicationMode: 'EXTERNAL' }],
    });
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.queryByRole('link', { name: '통계' })).not.toBeInTheDocument();
    expect(screen.getAllByText('모집을 먼저 선택하세요')).toHaveLength(2);
  });

  it('모집 목록 화면에서는 지원자가 클럽 진입 라우트로, 면접·통계만 비활성 안내로 표시된다', () => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}/recruitments`);
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.getByRole('link', { name: '지원자' })).toHaveAttribute(
      'href',
      `/manage/clubs/${CLUB_ID}/applicants`,
    );
    expect(screen.queryByRole('link', { name: '면접' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '통계' })).not.toBeInTheDocument();
    expect(screen.getAllByText('모집을 먼저 선택하세요')).toHaveLength(2);
  });

  it('신규 작성(/recruitments/new)은 모집 컨텍스트로 보지 않는다', () => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}/recruitments/new`);
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.getByRole('link', { name: '지원자' })).toHaveAttribute(
      'href',
      `/manage/clubs/${CLUB_ID}/applicants`,
    );
    expect(screen.queryByRole('link', { name: '통계' })).not.toBeInTheDocument();
  });

  it('클럽 단위 진입 라우트에서도 지원자 메뉴가 활성으로 표시된다', () => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}/applicants`);
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.getByRole('link', { name: '지원자' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '모집 관리' })).not.toHaveAttribute('aria-current');
  });

  it('특정 모집을 보는 중이면 지원자·통계가 해당 모집으로 가는 활성 링크가 된다', () => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}`);
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.getByRole('link', { name: '지원자' })).toHaveAttribute(
      'href',
      `/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}/applicants`,
    );
    expect(screen.getByRole('link', { name: '통계' })).toHaveAttribute(
      'href',
      `/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}/stats`,
    );
    expect(screen.queryByText('모집을 먼저 선택하세요')).not.toBeInTheDocument();
  });

  it('지원자 하위 페이지에서도 지원자·통계 링크가 같은 모집 컨텍스트를 유지한다', () => {
    mockUsePathname.mockReturnValue(
      `/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}/applicants`,
    );
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.getByRole('link', { name: '지원자' })).toHaveAttribute(
      'href',
      `/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}/applicants`,
    );
    expect(screen.getByRole('link', { name: '통계' })).toHaveAttribute(
      'href',
      `/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}/stats`,
    );
  });
});

describe('ManageNav — 외부 폼 모집 동선 차단', () => {
  beforeEach(() => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}`);
  });

  it('외부 폼 모집이면 지원자·면접·통계를 링크 대신 사용하지 않는다는 안내로 바꾼다', () => {
    mockRecruitmentDetail.mockReturnValue({ data: { applicationMode: 'EXTERNAL' } });
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.queryByRole('link', { name: '지원자' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '통계' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: '면접' })).not.toBeInTheDocument();
    expect(screen.getAllByText('외부 폼 모집은 사용하지 않아요')).toHaveLength(3);
  });

  it('자체 폼 모집이면 지원자·통계 링크를 그대로 둔다', () => {
    mockRecruitmentDetail.mockReturnValue({ data: { applicationMode: 'SELF' } });
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.getByRole('link', { name: '지원자' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '통계' })).toBeInTheDocument();
  });

  // fail-open — 모드를 아직 모르는 동안 숨기면 배포 전환기·조회 실패에 멀쩡한 진입점이 사라진다.
  it('모집 정보를 아직 못 받았으면 링크를 유지한다', () => {
    mockRecruitmentDetail.mockReturnValue({ data: undefined });
    render(<ManageNav currentClubId={CLUB_ID} />);

    expect(screen.getByRole('link', { name: '지원자' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '통계' })).toBeInTheDocument();
    expect(screen.queryByText('외부 폼 모집은 사용하지 않아요')).not.toBeInTheDocument();
  });
});

describe('ManageNav — 면접', () => {
  const RECRUITMENT_PATH = `/manage/clubs/${CLUB_ID}/recruitments/${RECRUITMENT_ID}`;

  it.each([
    ['면접을 쓰는 모집', { applicationMode: 'SELF', useInterview: true }],
    ['아직 모르는 모집(fail-open)', undefined],
  ])('보고 있는 모집이 %s이면 그 모집의 면접으로 간다', (_label, recruitment) => {
    mockUsePathname.mockReturnValue(RECRUITMENT_PATH);
    mockRecruitmentDetail.mockReturnValue({ data: recruitment });
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(screen.getByRole('link', { name: '면접' })).toHaveAttribute('href', `${RECRUITMENT_PATH}/interview`);
  });

  it('보고 있는 모집이 면접을 쓰지 않으면 이유를 알리고, 통계는 그대로 연다', () => {
    mockUsePathname.mockReturnValue(RECRUITMENT_PATH);
    mockRecruitmentDetail.mockReturnValue({ data: { applicationMode: 'SELF', useInterview: false } });
    // 진행 중인 다른 모집이 면접을 써도 보고 있는 모집이 먼저다.
    mockClubRecruitments.mockReturnValue({
      data: [{ id: 99, status: 'OPEN', applicationMode: 'SELF', useInterview: true }],
    });
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(screen.queryByRole('link', { name: '면접' })).not.toBeInTheDocument();
    expect(screen.getByText('면접을 쓰지 않는 모집이에요')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '통계' })).toBeInTheDocument();
  });

  it.each([
    [true, `${RECRUITMENT_PATH}/interview`],
    [false, null],
  ])('모집을 보고 있지 않으면 진행 중 모집을 따른다 — 면접 사용 %s', (useInterview, href) => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}`);
    mockClubRecruitments.mockReturnValue({
      data: [{ id: RECRUITMENT_ID, status: 'OPEN', applicationMode: 'SELF', useInterview }],
    });
    render(<ManageNav currentClubId={CLUB_ID} />);
    const interviewLink = screen.queryByRole('link', { name: '면접' });
    if (href === null) expect(interviewLink).not.toBeInTheDocument();
    else expect(interviewLink).toHaveAttribute('href', href);
  });

  it('면접 화면에서는 모집 관리 대신 면접이 켜진다', () => {
    mockUsePathname.mockReturnValue(`${RECRUITMENT_PATH}/interview/rounds/3`);
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(screen.getByRole('link', { name: '면접' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '모집 관리' })).not.toHaveAttribute('aria-current');
  });
});

describe('ManageNav — 가입 요청·공지·일정', () => {
  it('가입 요청 화면에서는 부원 관리 대신 가입 요청이 켜진다', () => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}/members/requests`);
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(screen.getByRole('link', { name: '가입 요청' })).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('link', { name: '부원 관리' })).not.toHaveAttribute('aria-current');
  });

  it.each([false, true])('공지·일정은 콘솔 밖 화면이라 새 창으로 열고 이름에도 알린다(접힘 %s)', (collapsed) => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}`);
    render(<ManageNav currentClubId={CLUB_ID} collapsed={collapsed} />);
    const notices = screen.getByRole('link', { name: /^공지·일정\s*\(새 창\)$/ });
    expect(notices).toHaveAttribute('href', `/clubs/${CLUB_ID}/member/notices`);
    expect(notices).toHaveAttribute('target', '_blank');
    expect(notices).toHaveAttribute('rel', 'noopener noreferrer');
  });
});

describe('ManageNav — 접힘 상태', () => {
  it('접힘 시 링크의 접근 가능한 이름은 유지되고 title 툴팁이 제공되며, 비활성 안내문은 숨겨진다', () => {
    mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}`);
    render(<ManageNav currentClubId={CLUB_ID} collapsed />);

    const dashboardLink = screen.getByRole('link', { name: '대시보드' });
    expect(dashboardLink).toHaveAttribute('title', '대시보드');
    expect(screen.queryByText('모집을 먼저 선택하세요')).not.toBeInTheDocument();
  });
});

describe('ManageNav — 시설 예약 메뉴(중앙동아리만 신청 가능)', () => {
  const managedClub = (centralClub: boolean) => ({
    data: [{ clubId: CLUB_ID, clubName: '동아리', logoUrl: null, myRole: 'LEADER', centralClub, activeRecruitmentCount: 0 }],
  });
  const facilityLink = () => screen.queryByRole('link', { name: '시설 예약' });

  beforeEach(() => mockUsePathname.mockReturnValue(`/manage/clubs/${CLUB_ID}`));

  it('중앙동아리면 메뉴가 있고, 예약 기록은 조회하지 않는다', () => {
    mockManagedClubs.mockReturnValue(managedClub(true));
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(facilityLink()).toHaveAttribute('href', `/manage/clubs/${CLUB_ID}/facility-bookings`);
    expect(mockFacilityBookings).toHaveBeenLastCalledWith(undefined);
  });

  it('운영 동아리 목록을 아직 모르면 숨기지 않는다(fail-open)', () => {
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(facilityLink()).toBeInTheDocument();
  });

  it('중앙동아리가 아니고 예약 기록이 없으면 메뉴를 숨긴다', () => {
    mockManagedClubs.mockReturnValue(managedClub(false));
    mockFacilityBookings.mockReturnValue({ data: [], isError: false });
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(facilityLink()).toBeNull();
    expect(mockFacilityBookings).toHaveBeenLastCalledWith(CLUB_ID);
  });

  it('중앙동아리가 아니어도 예약 기록이 있으면 메뉴를 남긴다 — 중앙 해제는 예약을 취소하지 않는다', () => {
    mockManagedClubs.mockReturnValue(managedClub(false));
    mockFacilityBookings.mockReturnValue({ data: [{ bookingId: 1 }], isError: false });
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(facilityLink()).toBeInTheDocument();
  });

  it('중앙동아리가 아니어도 예약 조회가 실패하면 메뉴를 숨기지 않는다 — 기록이 있을 수 있고 화면에 다시 시도가 있다', () => {
    mockManagedClubs.mockReturnValue(managedClub(false));
    mockFacilityBookings.mockReturnValue({ data: undefined, isError: true });
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(facilityLink()).toBeInTheDocument();
  });

  it('중앙동아리가 아니고 예약 기록을 아직 받는 중이면 메뉴를 그리지 않는다', () => {
    mockManagedClubs.mockReturnValue(managedClub(false));
    render(<ManageNav currentClubId={CLUB_ID} />);
    expect(facilityLink()).toBeNull();
  });
});
