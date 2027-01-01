import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';

import { todayKstDateString } from '@duing/hooks/datetime';
import type { AdminFeeClubSummary, AdminFeeDashboard } from '@duing/types';

/* ── 모듈 모킹 ─────────────────────────────────────────────── */
const mockClubsQuery = vi.fn();
const mockDashboardQuery = vi.fn();

vi.mock('@duing/hooks', () => ({
  useAdminFeeClubsQuery: (...args: unknown[]) => mockClubsQuery(...args),
  useAdminFeeDashboardQuery: (...args: unknown[]) => mockDashboardQuery(...args),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

// 검색어는 의도적으로 주소에 싣지 않는다 — replace 호출 여부로 그 약속을 지킨다.
// 기간·필터는 반대로 주소가 진실이라, replace 가 쓴 질의 문자열을 useSearchParams 가 되읽도록 이어 붙인다
// (실제 앱에서 Next 라우터가 하는 일을 흉내 낸 것 — 이 연결이 없으면 기간 변경을 화면에서 검증할 수 없다).
let currentSearch = '';
const mockPush = vi.fn();
const mockReplace = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush, replace: mockReplace }),
  useSearchParams: () => new URLSearchParams(currentSearch),
}));

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: React.ReactNode }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast: vi.fn() }),
  useOptionalToast: () => vi.fn(),
}));

// 디바운스는 타이밍 의존을 없애기 위해 항등 함수로 대체한다.
vi.mock('@/app/_lib/useDebouncedValue', () => ({
  useDebouncedValue: <T,>(value: T) => value,
}));

/* ── 대상 ───────────────────────────────────────────────────── */
import { AdminFeesPage } from '@/app/admin/fees/_pages/AdminFeesPage';
import { addDaysKst } from '@/app/_lib/semesterPeriod';
import { resolvePeriodParams } from '@/app/admin/fees/_lib/feePeriod';

/* ── 테스트 데이터 ───────────────────────────────────────────── */
function makeClub(overrides: Partial<AdminFeeClubSummary> = {}): AdminFeeClubSummary {
  return {
    clubId: 10,
    clubName: '두잉코드',
    clubStatus: 'ACTIVE',
    feeUsing: true,
    activePolicyCount: 1,
    memberCount: 48,
    billCount: 96,
    totalBilled: 2_880_000,
    totalPaid: 2_550_000,
    outstanding: 330_000,
    unpaidMemberCount: 11,
    lastPaidAt: '2026-08-01T02:30:00Z',
    lastTransactionAt: null,
    ...overrides,
  };
}

function makeDashboard(overrides: Partial<AdminFeeDashboard> = {}): AdminFeeDashboard {
  return {
    clubCount: 182,
    feeUsingClubCount: 64,
    totalBilled: 48_200_000,
    totalPaid: 41_350_000,
    totalOutstanding: 6_850_000,
    collectionRate: 85.8,
    openOpinionCount: 3,
    recentActivity: {
      since: '2026-08-04T15:00:00Z',
      eventCounts: { FEE_POLICY_UPDATED: 2, FEE_PAYMENT_VOIDED: 5 },
      newOpinionCount: 0,
    },
    ...overrides,
  };
}

function listSuccess(rows: AdminFeeClubSummary[]) {
  return {
    data: { content: rows, totalElements: rows.length, totalPages: 1, page: 0, size: 20 },
    isLoading: false,
    isSuccess: true,
    isError: false,
    refetch: vi.fn(),
  };
}

function listPlaceholder(rows: AdminFeeClubSummary[]) {
  return { ...listSuccess(rows), isPlaceholderData: true };
}

function rowByClub(clubName: string): HTMLElement {
  return screen.getByRole('row', { name: new RegExp(clubName) });
}

beforeEach(() => {
  vi.clearAllMocks();
  currentSearch = '';
  // router.replace 가 쓴 주소를 다음 렌더의 useSearchParams 가 읽는다.
  mockReplace.mockImplementation((url: string) => {
    currentSearch = url.split('?')[1] ?? '';
  });
  mockClubsQuery.mockReturnValue(listSuccess([makeClub()]));
  mockDashboardQuery.mockReturnValue({
    data: makeDashboard(),
    isLoading: false,
    isSuccess: true,
    isError: false,
    refetch: vi.fn(),
  });
});

describe('관리자 회비 감사 목록', () => {
  it('동아리별 집계를 통화 기호 없이 자릿수만 끊어 보여준다', () => {
    render(<AdminFeesPage />);

    const row = rowByClub('두잉코드');
    expect(within(row).getByText('330,000')).toBeInTheDocument();
    expect(within(row).getByText('2,880,000')).toBeInTheDocument();
    expect(screen.queryByText(/₩/)).toBeNull();
  });

  it('검색어는 주소에 싣지 않고 조회 파라미터로만 넘긴다', async () => {
    const user = userEvent.setup();
    render(<AdminFeesPage />);

    await user.type(screen.getByLabelText('동아리 검색'), '두잉코드');

    expect(mockClubsQuery).toHaveBeenLastCalledWith(expect.objectContaining({ q: '두잉코드' }));
    // 검색만으로는 주소를 건드리지 않는다.
    expect(mockReplace).not.toHaveBeenCalled();

    // 검색어를 문 채 주소가 실제로 갱신되는 경로까지 확인한다 — replace 가 아예 안 일어나는 상태만
    // 단언하면 "검색어가 주소에 실리지 않는다"는 약속을 사실상 검사하지 않는 셈이다.
    await user.selectOptions(screen.getByLabelText('기간'), 'LAST_30D');

    expect(mockReplace).toHaveBeenLastCalledWith(
      expect.not.stringContaining('두잉코드'),
      expect.anything(),
    );
    // 질의 문자열은 퍼센트 인코딩돼 실리므로 인코딩된 형태도 함께 막는다.
    expect(mockReplace).toHaveBeenLastCalledWith(
      expect.not.stringContaining(encodeURIComponent('두잉코드')),
      expect.anything(),
    );
  });

  it('기간 프리셋을 바꾸면 목록과 대시보드가 같은 from/to 로 다시 조회된다', async () => {
    const user = userEvent.setup();
    const { rerender } = render(<AdminFeesPage />);

    await user.selectOptions(screen.getByLabelText('기간'), 'LAST_30D');
    // 실제 앱에서는 replace 가 새 주소로 리렌더를 일으킨다 — 그 재진입을 흉내 낸다.
    rerender(<AdminFeesPage />);

    const today = todayKstDateString(new Date());
    const expected = { from: addDaysKst(today, -30), to: today };
    expect(mockClubsQuery).toHaveBeenLastCalledWith(expect.objectContaining(expected));
    expect(mockDashboardQuery).toHaveBeenLastCalledWith(expected);
    expect(mockReplace).toHaveBeenCalledWith('/admin/fees?period=LAST_30D', { scroll: false });
  });

  it.each([
    ['', '/admin/fees/10'],
    ['period=PREV_SEMESTER', '/admin/fees/10?period=PREV_SEMESTER'],
    ['period=ALL&sort=NAME&usage=USING', '/admin/fees/10?period=ALL'],
    [
      'period=CUSTOM&from=2026-03-01&to=2026-03-31',
      '/admin/fees/10?period=CUSTOM&from=2026-03-01&to=2026-03-31',
    ],
  ])('주소가 "%s" 면 이름 링크도 줄 클릭도 %s 로 간다', async (search, detailPath) => {
    currentSearch = search;
    const user = userEvent.setup();
    render(<AdminFeesPage />);

    expect(screen.getByRole('link', { name: '두잉코드' })).toHaveAttribute('href', detailPath);

    await user.click(within(rowByClub('두잉코드')).getByText('330,000'));
    expect(mockPush).toHaveBeenCalledWith(detailPath);
  });

  it('회비를 쓰지 않는 동아리 행은 흐리게 두고 집계를 해당 없음으로 적는다', () => {
    mockClubsQuery.mockReturnValue(
      listSuccess([
        makeClub({
          clubId: 20,
          clubName: '미사용동아리',
          feeUsing: false,
          activePolicyCount: 0,
          billCount: 0,
          totalBilled: 0,
          totalPaid: 0,
          outstanding: 0,
          unpaidMemberCount: 0,
          lastPaidAt: null,
        }),
      ]),
    );

    render(<AdminFeesPage />);

    const row = rowByClub('미사용동아리');
    expect(row.className).toContain('opacity-60');
    // 0 으로 적으면 "미수금 0 원"과 구분되지 않는다.
    expect(within(row).queryByText('0')).toBeNull();
    expect(within(row).getAllByText('—').length).toBeGreaterThan(0);
  });

  it('전체 기간 미수금이 고른 기간보다 많은 동아리에만 그 금액을 덧붙인다', () => {
    mockClubsQuery.mockReturnValue(
      listSuccess([
        makeClub({ clubId: 1, clubName: '이번 학기도 미납', outstanding: 330_000, totalOutstandingAllTime: 480_000 }),
        makeClub({ clubId: 2, clubName: '지난 학기만 미납', outstanding: 0, totalOutstandingAllTime: 160_000 }),
        makeClub({ clubId: 3, clubName: '이번 학기만 미납', outstanding: 200_000, totalOutstandingAllTime: 200_000 }),
        makeClub({ clubId: 4, clubName: '옛 서버', outstanding: 200_000 }),
      ]),
    );

    render(<AdminFeesPage />);

    const outstandingCell = (clubName: string) => within(rowByClub(clubName)).getAllByRole('cell')[6];
    expect(outstandingCell('이번 학기도 미납')).toHaveTextContent(/^330,000 ?전체 기간 480,000원$/);
    expect(outstandingCell('지난 학기만 미납')).toHaveTextContent(/^0 ?전체 기간 160,000원$/);
    expect(outstandingCell('이번 학기만 미납')).toHaveTextContent(/^200,000$/);
    expect(outstandingCell('옛 서버')).toHaveTextContent(/^200,000$/);
  });

  // PR-3 배포 전 응답에는 의견 집계 키 자체가 없다 — 그때 "undefined%"를 찍거나 터지면 안 된다.
  it('대시보드 응답에 의견·수납률 필드가 없어도 0 으로 채워 보여준다', () => {
    const legacy: Record<string, unknown> = { ...makeDashboard() };
    delete legacy.openOpinionCount;
    delete legacy.collectionRate;
    mockDashboardQuery.mockReturnValue({
      data: legacy,
      isLoading: false,
      isSuccess: true,
      isError: false,
      refetch: vi.fn(),
    });

    render(<AdminFeesPage />);

    const summary = screen.getByRole('list', { name: '회비 전체 현황' });
    expect(within(summary).getByText('0%')).toBeInTheDocument();
    expect(within(summary).getByText('0건')).toBeInTheDocument();
  });

  it('조회에 실패하면 다시 시도할 수 있게 안내한다', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockClubsQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isSuccess: false,
      isError: true,
      refetch,
    });

    render(<AdminFeesPage />);
    expect(screen.getByRole('alert')).toHaveTextContent('동아리 회비 현황을 불러오지 못했어요.');

    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('쪽을 옮긴 뒤 새 쪽 조회가 실패해도 초점은 목록 영역(표지)에 남는다 — 결과 카드와 함께 사라지지 않는다(#1581)', async () => {
    const firstPage = listSuccess([makeClub()]);
    mockClubsQuery.mockReturnValue({ ...firstPage, data: { ...firstPage.data, totalPages: 3 } });
    const { rerender } = render(<AdminFeesPage />);
    const listPager = screen.getByRole('navigation', { name: '동아리 회비 목록 페이지' });
    const listRegion = listPager.closest('[data-pagination-anchor]');

    await userEvent.setup().click(within(listPager).getByRole('button', { name: '다음' }));
    mockClubsQuery.mockReturnValue({ data: undefined, isLoading: false, isSuccess: false, isError: true, refetch: vi.fn() });
    rerender(<AdminFeesPage />);

    expect(screen.getByRole('alert')).toHaveTextContent('동아리 회비 현황을 불러오지 못했어요.');
    expect(listRegion).toHaveFocus();
    expect(document.activeElement).not.toBe(document.body);
  });

  it('조건 변경으로 이전 목록을 유지 중이면 표를 딤 처리하고 aria-busy 로 알린다', () => {
    mockClubsQuery.mockReturnValue(listPlaceholder([makeClub()]));

    render(<AdminFeesPage />);

    const busyWrapper = screen.getByRole('table').closest('[aria-busy]');
    expect(busyWrapper).not.toBeNull();
    expect(busyWrapper).toHaveAttribute('aria-busy', 'true');
    expect(busyWrapper?.className).toContain('opacity-60');
  });

  it('갱신이 끝나면 딤과 aria-busy 가 해제된다', () => {
    mockClubsQuery.mockReturnValue({ ...listSuccess([makeClub()]), isPlaceholderData: false });

    render(<AdminFeesPage />);

    const wrapper = screen.getByRole('table').closest('[aria-busy]');
    expect(wrapper).toHaveAttribute('aria-busy', 'false');
    expect(wrapper?.className ?? '').not.toContain('opacity-60');
  });
});

describe('관리자 회비 감사 목록 — 어느 기간의 숫자인지', () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00+09:00') });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const dashboardReturns = (dashboard: AdminFeeDashboard | undefined) =>
    mockDashboardQuery.mockReturnValue({ data: dashboard, isLoading: !dashboard, isSuccess: !!dashboard, isError: false, refetch: vi.fn() });
  const kpi = (label: string) =>
    within(screen.getByRole('list', { name: '회비 전체 현황' })).getByText(label).closest('li');
  const EMPTY_SEMESTER = '이번 학기에 시작한 청구가 아직 없어요.';

  it('처음 목록·대시보드 요청에 from 만 실린다', () => {
    render(<AdminFeesPage />);

    expect(screen.getByLabelText('기간')).toHaveValue('SEMESTER');
    expect(mockDashboardQuery.mock.lastCall).toStrictEqual([{ from: '2026-09-01' }]);
    expect(mockClubsQuery.mock.lastCall?.[0]).toMatchObject({ from: '2026-09-01' });
    expect(mockClubsQuery.mock.lastCall?.[0]).not.toHaveProperty('to');
  });

  it.each([
    ['', '2026.09.01부터 시작한 청구'],
    ['period=PREV_SEMESTER', '2026.03.01 ~ 2026.08.31에 시작한 청구'],
    ['period=CUSTOM&to=2026-08-31', '2026.08.31까지 시작한 청구'],
  ])('주소가 "%s" 면 선택 아래에 "%s" 라고 적는다', (search, caption) => {
    currentSearch = search;
    render(<AdminFeesPage />);

    expect(screen.getByText(caption)).toBeInTheDocument();
  });

  it('전체는 구간을 적지 않는다', () => {
    currentSearch = 'period=ALL';
    render(<AdminFeesPage />);

    expect(screen.getByLabelText('기간')).toHaveValue('ALL');
    expect(screen.queryByText(/시작한 청구/)).toBeNull();
  });

  it('미수금 아래에 전체 기간 금액을 적는다', () => {
    dashboardReturns(makeDashboard({ totalOutstandingAllTime: 7_390_000 }));
    render(<AdminFeesPage />);

    expect(kpi('미수금')).toHaveTextContent('미수금6,850,000원전체 기간 7,390,000원');
  });

  it.each([
    ['전체를 고르면', 'period=ALL', 7_390_000],
    ['날짜를 비운 직접 선택이면', 'period=CUSTOM', 7_390_000],
    ['값이 없으면(옛 서버)', '', undefined],
  ])('"전체 기간 ○○원"은 %s 없다', (_label, search, totalOutstandingAllTime) => {
    currentSearch = search;
    dashboardReturns(makeDashboard({ totalOutstandingAllTime }));
    render(<AdminFeesPage />);

    expect(kpi('미수금')).toHaveTextContent('미수금6,850,000원');
    expect(screen.queryByText(/전체 기간/)).toBeNull();
  });

  it('이번 학기 totalBilled 가 0이면 청구가 아직 없다고 적는다', () => {
    dashboardReturns(makeDashboard({ totalBilled: 0 }));
    render(<AdminFeesPage />);

    expect(screen.getByText(EMPTY_SEMESTER)).toBeInTheDocument();
  });

  it.each([
    ['이번 학기 청구가 있으면', '', makeDashboard()],
    ['다른 기간이면', 'period=PREV_SEMESTER', makeDashboard({ totalBilled: 0 })],
    ['아직 받는 중이면', '', undefined],
  ])('%s 청구가 없다는 안내도 없다', (_label, search, dashboard) => {
    currentSearch = search;
    dashboardReturns(dashboard);
    render(<AdminFeesPage />);

    expect(screen.queryByText(EMPTY_SEMESTER)).toBeNull();
  });
});

describe('기간 프리셋 환산', () => {
  // 학기 경계는 서버가 모르는 프론트 상수라, 경계일과 윤년을 직접 못 박아 둔다(스펙 §7.0).
  it('3~8월은 1학기 시작일(3/1)부터로 환산한다 — 끝은 싣지 않는다', () => {
    expect(resolvePeriodParams({ preset: 'SEMESTER' }, kstNoon('2026-03-01'))).toStrictEqual({
      from: '2026-03-01',
    });
    expect(resolvePeriodParams({ preset: 'SEMESTER' }, kstNoon('2026-08-31'))).toStrictEqual({
      from: '2026-03-01',
    });
  });

  it('9~12월은 2학기 시작 해를, 1~2월은 전년도를 시작 해로 본다', () => {
    expect(resolvePeriodParams({ preset: 'SEMESTER' }, kstNoon('2026-09-01'))).toStrictEqual({
      from: '2026-09-01',
    });
    expect(resolvePeriodParams({ preset: 'SEMESTER' }, kstNoon('2027-01-15'))).toStrictEqual({
      from: '2026-09-01',
    });
  });

  it('지난 학기는 양 끝을 싣고, 윤년의 2학기 끝은 2월 29일이다', () => {
    expect(resolvePeriodParams({ preset: 'PREV_SEMESTER' }, kstNoon('2026-12-30'))).toStrictEqual({
      from: '2026-03-01',
      to: '2026-08-31',
    });
    expect(resolvePeriodParams({ preset: 'PREV_SEMESTER' }, kstNoon('2028-03-01'))).toStrictEqual({
      from: '2027-09-01',
      to: '2028-02-29',
    });
  });

  it('올해는 오늘이 아니라 12월 31일까지다', () => {
    expect(resolvePeriodParams({ preset: 'YEAR' }, kstNoon('2026-05-10'))).toStrictEqual({
      from: '2026-01-01',
      to: '2026-12-31',
    });
  });

  it('전체는 기간 파라미터를 아예 보내지 않는다', () => {
    expect(resolvePeriodParams({ preset: 'ALL' }, kstNoon('2026-08-04'))).toEqual({});
  });
});

/** KST 정오 — 자정 기준으로 잡으면 실행 환경 시간대에 따라 날짜가 하루 밀린다. */
function kstNoon(date: string): Date {
  return new Date(`${date}T12:00:00+09:00`);
}
