import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import { todayKstDateString } from '@duing/hooks/datetime';
import type { AdminJoinLinkStatus, AdminRecruitmentDetail, RecruitmentClosedVia } from '@duing/types';

/* ── 모듈 모킹 ─────────────────────────────────────────────── */
const mockDetailQuery = vi.fn();
const mockForceClose = vi.fn();
// 자체 지원 모집이면 지원자 패널이 함께 붙는다 — 패널이 쓰는 훅까지 대체해야 상세 화면이 렌더된다.
const mockApplicantsQuery = vi.fn();

vi.mock('@duing/hooks', () => ({
  useAdminRecruitmentDetailQuery: (...args: unknown[]) => mockDetailQuery(...args),
  useForceCloseRecruitmentMutation: () => ({ mutate: mockForceClose, isPending: false }),
  useAdminApplicantsQuery: (...args: unknown[]) => mockApplicantsQuery(...args),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

const mockAddToast = vi.fn();
vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast: mockAddToast }),
  useOptionalToast: () => vi.fn(),
}));

const { MockApiError } = vi.hoisted(() => {
  class MockApiError extends Error {
    status: number;
    constructor(status: number, message = 'api error') {
      super(message);
      this.status = status;
      this.name = 'ApiError';
    }
  }
  return { MockApiError };
});
vi.mock('@duing/api', () => ({ ApiError: MockApiError }));

/* ── 대상 ───────────────────────────────────────────────────── */
import { AdminRecruitmentDetailPage } from '@/app/admin/recruitments/_pages/AdminRecruitmentDetailPage';

/* ── 테스트 데이터 ───────────────────────────────────────────── */
function makeJoinLink(overrides: Partial<AdminJoinLinkStatus> = {}): AdminJoinLinkStatus {
  return {
    linkStatus: 'ACTIVE',
    generation: 12,
    maxUses: 40,
    usedCount: 12,
    totalRequestCount: 12,
    pendingCount: 3,
    enrolledCount: 9,
    joinWindowDays: 14,
    joinExpiresAt: null,
    ...overrides,
  };
}

// 하드코딩한 절대 날짜는 그 날이 지나면 테스트를 깨뜨린다 — 오늘 기준 상대 날짜로 만든다.
const TOMORROW = todayKstDateString(new Date(Date.now() + 86_400_000));

function makeDetail(overrides: Partial<AdminRecruitmentDetail> = {}): AdminRecruitmentDetail {
  return {
    recruitmentId: 5,
    clubId: 10,
    clubName: '두잉코드',
    title: '2026 신입 부원 모집',
    applicationMode: 'SELF',
    status: 'OPEN',
    displayStatus: 'OPEN',
    closedAt: null,
    applicantCount: 12,
    startDate: '2026-03-02',
    // 진행 중 조합은 서버가 실제로 만들 수 있어야 한다 — 지난 종료일 + displayStatus OPEN 은
    // 존재하지 않는 조합이라 픽스처가 거짓말을 하게 된다.
    endDate: TOMORROW,
    updatedAt: '2026-08-01T02:30:00Z',
    externalFormUrl: null,
    joinLink: null,
    ...overrides,
  };
}

function detailSuccess(detail: AdminRecruitmentDetail) {
  return { data: detail, isLoading: false, isSuccess: true, isError: false, refetch: vi.fn() };
}

function externalDetail(overrides: Partial<AdminRecruitmentDetail> = {}): AdminRecruitmentDetail {
  return makeDetail({
    applicationMode: 'EXTERNAL',
    applicantCount: null,
    externalFormUrl: 'https://forms.gle/abc123',
    joinLink: makeJoinLink(),
    ...overrides,
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  mockDetailQuery.mockReturnValue(detailSuccess(makeDetail()));
  mockApplicantsQuery.mockReturnValue({
    data: { total: 0, statusCounts: {}, applicants: [] },
    isLoading: false,
    isSuccess: true,
    isError: false,
    refetch: vi.fn(),
  });
});

describe('관리자 모집 상세', () => {
  it('공통 메타로 동아리·제목·상태를 보여준다', () => {
    render(<AdminRecruitmentDetailPage recruitmentId={5} />);

    expect(screen.getByText('두잉코드')).toBeInTheDocument();
    expect(screen.getByText('2026 신입 부원 모집')).toBeInTheDocument();
    expect(screen.getByText('모집중')).toBeInTheDocument();
  });

  it('마감된 모집에는 강제 마감 버튼을 두지 않는다', () => {
    mockDetailQuery.mockReturnValue(
      detailSuccess(makeDetail({ status: 'CLOSED', displayStatus: 'CLOSED' })),
    );

    render(<AdminRecruitmentDetailPage recruitmentId={5} />);

    expect(screen.queryByRole('button', { name: '강제 마감' })).toBeNull();
  });

  it('마감된 모집은 마감 시각을 함께 보여준다', () => {
    // 강제 마감의 주체인 화면인데 언제 마감됐는지 조회할 방법이 없었다(#896).
    mockDetailQuery.mockReturnValue(
      detailSuccess(
        makeDetail({ status: 'CLOSED', displayStatus: 'CLOSED', closedAt: '2026-08-01T05:00:00Z' }),
      ),
    );

    render(<AdminRecruitmentDetailPage recruitmentId={5} />);

    expect(screen.getByText('마감 시각')).toBeInTheDocument();
  });

  it('마감 시각이 없으면 그 줄 자체를 띄우지 않는다', () => {
    // 마감 전이거나 종료 시각이 없는 레거시 건 — 없는 시각을 지어내거나 빈칸으로 보여주지 않는다.
    mockDetailQuery.mockReturnValue(detailSuccess(makeDetail({ closedAt: null })));

    render(<AdminRecruitmentDetailPage recruitmentId={5} />);

    expect(screen.queryByText('마감 시각')).toBeNull();
  });

  it('마감 경로가 있으면 경로와 마감한 사람 이름을 보여준다(#1583)', () => {
    mockDetailQuery.mockReturnValue(
      detailSuccess(
        makeDetail({
          status: 'CLOSED',
          displayStatus: 'CLOSED',
          closedAt: '2026-08-01T05:00:00Z',
          closedVia: 'ADMIN_FORCE',
          closedByName: '김총무',
        }),
      ),
    );

    render(<AdminRecruitmentDetailPage recruitmentId={5} />);

    expect(screen.getByText('마감 경로')).toBeInTheDocument();
    expect(screen.getByText('총동연 김총무 강제 마감')).toBeInTheDocument();
  });

  it('마감한 사람이 탈퇴했으면 탈퇴한 회원으로 읽는다', () => {
    mockDetailQuery.mockReturnValue(
      detailSuccess(
        makeDetail({ status: 'CLOSED', displayStatus: 'CLOSED', closedVia: 'MANAGER', closedByName: null }),
      ),
    );

    render(<AdminRecruitmentDetailPage recruitmentId={5} />);

    expect(screen.getByText('운영진 탈퇴한 회원 마감')).toBeInTheDocument();
  });

  it('경로가 없거나(레거시·옛 서버) 모르는 값이면 마감 경로 줄을 띄우지 않는다', () => {
    mockDetailQuery.mockReturnValue(
      detailSuccess(makeDetail({ status: 'CLOSED', displayStatus: 'CLOSED', closedVia: null })),
    );
    const { unmount } = render(<AdminRecruitmentDetailPage recruitmentId={5} />);
    expect(screen.queryByText('마감 경로')).toBeNull();
    unmount();

    mockDetailQuery.mockReturnValue(
      detailSuccess(
        makeDetail({
          status: 'CLOSED',
          displayStatus: 'CLOSED',
          closedVia: 'SOMETHING_NEW' as unknown as RecruitmentClosedVia,
          closedByName: '김총무',
        }),
      ),
    );
    render(<AdminRecruitmentDetailPage recruitmentId={5} />);
    expect(screen.queryByText('마감 경로')).toBeNull();
    expect(screen.queryByText(/SOMETHING_NEW/)).toBeNull();
  });

  it('자체 지원 모집에는 외부 모집 안내 대신 지원자 패널을 붙인다', () => {
    render(<AdminRecruitmentDetailPage recruitmentId={5} />);

    expect(screen.queryByText(/외부 모집은 두잉에서 지원서를 관리하지 않습니다/)).toBeNull();
    expect(mockApplicantsQuery).toHaveBeenCalledWith(5, expect.anything());
  });

  describe('외부 폼 모집', () => {
    it('두잉이 지원서를 관리하지 않는다는 안내와 회원 등록 절차를 알린다', () => {
      mockDetailQuery.mockReturnValue(detailSuccess(externalDetail()));

      render(<AdminRecruitmentDetailPage recruitmentId={5} />);

      expect(
        screen.getByText(
          '외부 모집은 두잉에서 지원서를 관리하지 않습니다. 회원 등록은 가입 링크 → 가입 요청 → 운영진 승인 절차로 진행됩니다.',
        ),
      ).toBeInTheDocument();
    });

    it('외부 폼 주소를 플랫폼명과 함께 새 탭 링크로 연다', () => {
      mockDetailQuery.mockReturnValue(detailSuccess(externalDetail()));

      render(<AdminRecruitmentDetailPage recruitmentId={5} />);

      const formLink = screen.getByRole('link', { name: /Google Forms/ });
      expect(formLink).toHaveAttribute('href', 'https://forms.gle/abc123');
      expect(formLink).toHaveAttribute('target', '_blank');
    });

    it('가입 링크 현황 네 칸을 서버 값 그대로 보여준다', () => {
      mockDetailQuery.mockReturnValue(detailSuccess(externalDetail()));

      render(<AdminRecruitmentDetailPage recruitmentId={5} />);

      expect(screen.getByText('가입 링크 상태')).toBeInTheDocument();
      expect(screen.getByText('활성')).toBeInTheDocument();
      expect(screen.getByText('가입 요청')).toBeInTheDocument();
      expect(screen.getByText('12건')).toBeInTheDocument();
      expect(screen.getByText('승인 대기')).toBeInTheDocument();
      expect(screen.getByText('3건')).toBeInTheDocument();
      expect(screen.getByText('회원 등록')).toBeInTheDocument();
      expect(screen.getByText('9명')).toBeInTheDocument();
    });

    it('활성 링크가 없으면 링크 없음으로 읽힌다', () => {
      mockDetailQuery.mockReturnValue(detailSuccess(externalDetail({ joinLink: null })));

      render(<AdminRecruitmentDetailPage recruitmentId={5} />);

      expect(screen.getByText('링크 없음')).toBeInTheDocument();
    });

    it('지원자 목록은 아예 렌더하지 않는다 — 두잉에 지원 데이터가 없다', () => {
      mockDetailQuery.mockReturnValue(detailSuccess(externalDetail()));

      render(<AdminRecruitmentDetailPage recruitmentId={5} />);

      expect(screen.queryByRole('table')).toBeNull();
      expect(screen.queryByText('0명')).toBeNull();
    });
  });

  describe('강제 마감', () => {
    it('마감에 성공하면 안내 토스트를 띄우고 다이얼로그를 닫는다', async () => {
      const user = userEvent.setup();
      mockForceClose.mockImplementation((_variables, options) => options.onSuccess());

      render(<AdminRecruitmentDetailPage recruitmentId={5} />);
      await user.click(screen.getByRole('button', { name: '강제 마감' }));
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: '강제 마감' }),
      );

      expect(mockForceClose).toHaveBeenCalledWith(
        { recruitmentId: 5, payload: { reason: undefined } },
        expect.anything(),
      );
      expect(mockAddToast).toHaveBeenCalledWith('모집을 마감했습니다.');
      expect(screen.queryByRole('dialog')).toBeNull();
    });

    it('입력한 사유를 다듬어 함께 보낸다', async () => {
      const user = userEvent.setup();
      mockForceClose.mockImplementation((_variables, options) => options.onSuccess());

      render(<AdminRecruitmentDetailPage recruitmentId={5} />);
      await user.click(screen.getByRole('button', { name: '강제 마감' }));
      await user.type(screen.getByLabelText('마감 사유 (선택)'), '  기간 경과 방치  ');
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: '강제 마감' }),
      );

      expect(mockForceClose).toHaveBeenCalledWith(
        { recruitmentId: 5, payload: { reason: '기간 경과 방치' } },
        expect.anything(),
      );
    });

    it('이미 마감된 모집이면 다이얼로그를 열어 둔 채 그 사실을 알린다', async () => {
      const user = userEvent.setup();
      mockForceClose.mockImplementation((_variables, options) =>
        options.onError(new MockApiError(409)),
      );

      render(<AdminRecruitmentDetailPage recruitmentId={5} />);
      await user.click(screen.getByRole('button', { name: '강제 마감' }));
      await user.click(
        within(screen.getByRole('dialog')).getByRole('button', { name: '강제 마감' }),
      );

      expect(screen.getByText('이미 마감된 모집입니다.')).toBeInTheDocument();
      expect(screen.getByRole('dialog')).toBeInTheDocument();
      expect(mockAddToast).not.toHaveBeenCalled();
    });
  });
});
