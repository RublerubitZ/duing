import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import type {
  AdminFeeAccount,
  AdminFeeBillRow,
  AdminFeeClubDetail,
  AdminFeePaymentRow,
  AdminFeePeriodParams,
} from '@duing/types';

/* ── 모듈 모킹 ─────────────────────────────────────────────── */
const mockDetailQuery = vi.fn();
const mockPoliciesQuery = vi.fn();
const mockBillsQuery = vi.fn();
const mockPaymentsQuery = vi.fn();
const mockAccountQuery = vi.fn();
const mockAuditLogsQuery = vi.fn();
const mockAnomaliesQuery = vi.fn();
const mockCommentsQuery = vi.fn();

vi.mock('@duing/hooks', () => ({
  useAdminFeeClubDetailQuery: (...args: unknown[]) => mockDetailQuery(...args),
  useAdminFeePoliciesQuery: (...args: unknown[]) => mockPoliciesQuery(...args),
  useAdminFeeBillsQuery: (...args: unknown[]) => mockBillsQuery(...args),
  useAdminFeePaymentsQuery: (...args: unknown[]) => mockPaymentsQuery(...args),
  useAdminFeeAccountQuery: (...args: unknown[]) => mockAccountQuery(...args),
  useAdminFeeAuditLogsQuery: (...args: unknown[]) => mockAuditLogsQuery(...args),
  useAdminFeeAnomaliesQuery: (...args: unknown[]) => mockAnomaliesQuery(...args),
  useAdminFeeAuditCommentsQuery: (...args: unknown[]) => mockCommentsQuery(...args),
  useCreateFeeAuditCommentMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useUpdateFeeAuditCommentMutation: () => ({ mutate: vi.fn(), isPending: false }),
  useDeleteFeeAuditCommentMutation: () => ({ mutate: vi.fn(), isPending: false }),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

// 기간·탭은 주소가 진실이라, replace 가 쓴 질의 문자열을 다음 렌더의 useSearchParams 가 되읽도록 잇는다
// (실제 앱에서 Next 라우터가 하는 일을 흉내 낸 것 — 이 연결이 없으면 탭 전환을 화면에서 검증할 수 없다).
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
import { AdminFeeClubDetailPage } from '@/app/admin/fees/[clubId]/_pages/AdminFeeClubDetailPage';
import { resolvePeriodParams } from '@/app/admin/fees/_lib/feePeriod';

const CLUB_ID = 7;
/** 상세의 기본 기간은 이번 학기다 — 주소에 기간이 없으면 학기 시작일만 싣고 묻는다. */
const DEFAULT_PERIOD: AdminFeePeriodParams = resolvePeriodParams({ preset: 'SEMESTER' });
/** 절대 날짜를 박으면 그날이 오는 순간 테스트가 깨진다. */
const LAST_30D_PERIOD = resolvePeriodParams({ preset: 'LAST_30D' });

/* ── 테스트 데이터 ───────────────────────────────────────────── */
function makeDetail(overrides: Partial<AdminFeeClubDetail> = {}): AdminFeeClubDetail {
  return {
    clubId: CLUB_ID,
    clubName: '멋쟁이사자처럼',
    clubStatus: 'ACTIVE',
    memberCount: 48,
    activePolicyCount: 1,
    billCount: 96,
    paidCount: 80,
    unpaidCount: 11,
    overdueCount: 4,
    cancelledCount: 1,
    totalBilled: 2_880_000,
    totalPaid: 2_550_000,
    outstanding: 330_000,
    collectionRate: 88.5,
    bankMatchingActive: true,
    ...overrides,
  };
}

function makeBill(overrides: Partial<AdminFeeBillRow> = {}): AdminFeeBillRow {
  return {
    billId: 512,
    userId: 31,
    userName: '김회원',
    studentId: '20231234',
    generation: 12,
    policyName: '2026-1학기 회비',
    billingPeriod: '2026-08',
    amount: 30_000,
    paidAmount: 0,
    status: 'PENDING',
    overdue: false,
    createdAt: '2026-07-01T01:00:00Z',
    dueDate: '2026-07-31',
    lastPaidAt: null,
    ...overrides,
  };
}

function makePayment(overrides: Partial<AdminFeePaymentRow> = {}): AdminFeePaymentRow {
  return {
    paymentId: 900,
    billId: 512,
    userName: '김회원',
    amount: 30_000,
    method: 'TRANSFER',
    paidAt: '2026-07-20T01:00:00Z',
    matchType: 'AUTO',
    counterparty: '김회원',
    recordedByName: '박운영',
    status: 'ACTIVE',
    voidedByName: null,
    voidedAt: null,
    voidReason: null,
    ...overrides,
  };
}

function makeAccount(overrides: Partial<AdminFeeAccount> = {}): AdminFeeAccount {
  return {
    registered: true,
    bank: 'KB',
    maskedAccountNumber: '****7890',
    accountHolder: '멋쟁이사자처럼 김대표',
    bankMatchingActive: true,
    ...overrides,
  };
}

function pageSuccess<T>(rows: T[]) {
  return {
    data: { content: rows, totalElements: rows.length, totalPages: 1, page: 0, size: 20 },
    isLoading: false,
    isSuccess: true,
    isError: false,
    refetch: vi.fn(),
  };
}

function success<T>(payload: T) {
  return { data: payload, isLoading: false, isSuccess: true, isError: false, refetch: vi.fn() };
}

function renderDetail() {
  return render(<AdminFeeClubDetailPage clubId={CLUB_ID} />);
}

beforeEach(() => {
  vi.clearAllMocks();
  currentSearch = '';
  mockReplace.mockImplementation((url: string) => {
    currentSearch = url.split('?')[1] ?? '';
  });
  mockDetailQuery.mockReturnValue(success(makeDetail()));
  mockPoliciesQuery.mockReturnValue(success([]));
  mockBillsQuery.mockReturnValue(pageSuccess([makeBill()]));
  mockPaymentsQuery.mockReturnValue(pageSuccess([makePayment()]));
  mockAccountQuery.mockReturnValue(success(makeAccount()));
  mockAuditLogsQuery.mockReturnValue(pageSuccess([]));
  mockAnomaliesQuery.mockReturnValue(
    success({
      evaluatedAt: '2026-08-04T02:00:00Z',
      window: { from: '2026-07-05', to: '2026-08-04' },
      anomalies: [],
    }),
  );
  mockCommentsQuery.mockReturnValue(success([]));
});

describe('관리자 회비 감사 상세', () => {
  it('탭을 다 돌아도 상세 열람 조회는 렌더당 한 번뿐이다', async () => {
    const user = userEvent.setup();
    const { rerender } = renderDetail();

    expect(mockDetailQuery).toHaveBeenCalledTimes(1);
    expect(mockDetailQuery).toHaveBeenCalledWith(CLUB_ID, DEFAULT_PERIOD);

    for (const tabLabel of [
      '정책',
      '청구',
      '납부',
      '계좌',
      '감사 로그',
      '이상징후',
      '의견·메모',
      '개요',
    ]) {
      await user.click(screen.getByRole('tab', { name: tabLabel }));
      mockDetailQuery.mockClear();
      rerender(<AdminFeeClubDetailPage clubId={CLUB_ID} />);

      // 탭 컴포넌트가 같은 훅을 또 부르면 렌더 한 번에 두 건이 찍힌다 = 열람 감사 행 증식.
      expect(mockDetailQuery).toHaveBeenCalledTimes(1);
      // 인자가 그대로여야 React Query 키가 유지돼 staleTime 이 재조회를 막는다.
      expect(mockDetailQuery).toHaveBeenCalledWith(CLUB_ID, DEFAULT_PERIOD);
    }
  });

  it('상세를 열면 상세 요청이 1번이고 "전체 기간 ○○원"이 보인다', () => {
    mockDetailQuery.mockReturnValue(success(makeDetail({ totalOutstandingAllTime: 410_000 })));
    renderDetail();

    expect(mockDetailQuery).toHaveBeenCalledTimes(1);
    const outstanding = within(screen.getByRole('list', { name: '동아리 회비 현황' }))
      .getByText('미수금')
      .closest('li');
    expect(outstanding).toHaveTextContent('330,000원');
    expect(outstanding).toHaveTextContent('전체 기간 410,000원');
  });

  it.each([
    ['전체를 고르면', 'period=ALL', 410_000],
    ['날짜를 비운 직접 선택이면', 'period=CUSTOM', 410_000],
    ['서버가 값을 주지 않으면', '', undefined],
  ])('%s "전체 기간 ○○원"이 없다', (_label, search, totalOutstandingAllTime) => {
    currentSearch = search;
    mockDetailQuery.mockReturnValue(success(makeDetail({ totalOutstandingAllTime })));
    renderDetail();

    expect(screen.getByRole('list', { name: '동아리 회비 현황' })).toHaveTextContent('330,000원');
    expect(screen.queryByText(/전체 기간/)).toBeNull();
  });

  it('이번 학기 청구가 0건이면 요약 아래에 까닭을 적는다', () => {
    mockDetailQuery.mockReturnValue(success(makeDetail({ billCount: 0, totalBilled: 0, collectionRate: 0 })));
    renderDetail();

    expect(screen.getByText('이번 학기에 시작한 청구가 아직 없어요.')).toBeInTheDocument();
  });

  it.each([
    ['지난 학기가 0건이면', 'period=PREV_SEMESTER', 0],
    // 취소만 있으면 청구액은 0 이지만 건수는 2 다 — "청구 건수 2건"과 부딪히지 않게 한다.
    ['이번 학기에 취소된 청구만 있으면', '', 2],
  ])('%s 이번 학기에 청구가 없다고 적지 않는다', (_label, search, billCount) => {
    currentSearch = search;
    mockDetailQuery.mockReturnValue(
      success(makeDetail({ billCount, cancelledCount: billCount, totalBilled: 0, collectionRate: 0 })),
    );
    renderDetail();

    expect(screen.getByRole('list', { name: '동아리 회비 현황' })).toHaveTextContent(`청구 건수${billCount}건`);
    expect(screen.queryByText(/아직 없어요/)).toBeNull();
  });

  it.each([
    ['청구', 'bills'],
    ['납부', 'payments'],
  ])('%s 탭 — formerMember 면 이름 옆에 "나간 부원", 이름이 null 이면 "탈퇴 회원"만', (_label, tab) => {
    currentSearch = `tab=${tab}`;
    mockBillsQuery.mockReturnValue(
      pageSuccess([
        makeBill({ billId: 1, userName: '문태윤', formerMember: true, generation: null }),
        makeBill({ billId: 2, userName: null, formerMember: true, studentId: null, generation: null }),
        makeBill({ billId: 3, userName: '정하늘', formerMember: false }),
        makeBill({ billId: 4, userName: '오세린' }),
      ]),
    );
    mockPaymentsQuery.mockReturnValue(
      pageSuccess([
        makePayment({ paymentId: 1, userName: '문태윤', formerMember: true }),
        makePayment({ paymentId: 2, userName: null, formerMember: true }),
        makePayment({ paymentId: 3, userName: '정하늘', formerMember: false }),
        makePayment({ paymentId: 4, userName: '오세린' }),
      ]),
    );
    renderDetail();

    expect(screen.getByRole('cell', { name: '문태윤 나간 부원' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '탈퇴 회원' })).toBeInTheDocument();
    expect(screen.getByRole('cell', { name: '정하늘' })).toBeInTheDocument();
    // 옛 서버는 값을 주지 않는다 — 모르면 붙이지 않는다.
    expect(screen.getByRole('cell', { name: '오세린' })).toBeInTheDocument();
    expect(screen.getAllByText('나간 부원')).toHaveLength(1);
  });

  it.each(['overview', 'policies', 'bills'])('%s 탭에는 "시작한 청구"의 구간이라고 적는다', (tab) => {
    currentSearch = `period=LAST_30D&tab=${tab}`;
    renderDetail();

    expect(screen.getByText(/^\d{4}\.\d{2}\.\d{2} ~ \d{4}\.\d{2}\.\d{2}에 시작한 청구$/)).toBeInTheDocument();
  });

  it.each(['payments', 'audit-logs'])('납부·감사 로그 탭에는 "시작한 청구"라는 말이 없다 — %s', (tab) => {
    currentSearch = `period=LAST_30D&tab=${tab}`;
    renderDetail();

    // 구간은 그대로 적는다 — 이 탭들은 같은 구간을 납부일·기록 시각에 쓴다.
    expect(screen.getByText(/^\d{4}\.\d{2}\.\d{2} ~ \d{4}\.\d{2}\.\d{2}$/)).toBeInTheDocument();
    expect(screen.queryByText(/시작한 청구/)).toBeNull();
  });

  it.each([
    ['tab=bills', '/admin/fees'],
    ['period=PREV_SEMESTER&tab=bills', '/admin/fees?period=PREV_SEMESTER'],
    ['period=CUSTOM&from=2026-04-01&to=2026-04-30', '/admin/fees?period=CUSTOM&from=2026-04-01&to=2026-04-30'],
  ])('"목록으로"는 고른 기간만 싣는다 — "%s"', (search, href) => {
    currentSearch = search;
    renderDetail();

    expect(screen.getByRole('link', { name: '목록으로' })).toHaveAttribute('href', href);
  });

  it('마감이 지난 미납 청구는 저장된 상태보다 연체를 앞세워 보여준다', () => {
    currentSearch = 'tab=bills';
    mockBillsQuery.mockReturnValue(
      // 연체 전이 배치가 늦으면 status 는 아직 PENDING 인 채로 overdue 만 참이 된다.
      pageSuccess([makeBill({ status: 'PENDING', overdue: true })]),
    );

    renderDetail();

    const row = screen.getByRole('row', { name: /김회원/ });
    expect(within(row).getByText('연체')).toBeInTheDocument();
    expect(within(row).queryByText('납부대기')).toBeNull();
  });

  it('완납 청구에는 연체 배지를 씌우지 않는다', () => {
    currentSearch = 'tab=bills';
    mockBillsQuery.mockReturnValue(
      pageSuccess([makeBill({ status: 'PAID', paidAmount: 30_000, overdue: true })]),
    );

    renderDetail();

    const row = screen.getByRole('row', { name: /김회원/ });
    expect(within(row).getByText('납부완료')).toBeInTheDocument();
    expect(within(row).queryByText('연체')).toBeNull();
  });

  it('연체 필터칩을 누르면 서버에 OVERDUE 필터로 다시 묻는다', async () => {
    const user = userEvent.setup();
    currentSearch = 'tab=bills';
    renderDetail();

    await user.click(
      within(screen.getByRole('group', { name: '청구 상태 필터' })).getByRole('button', {
        name: '연체',
      }),
    );

    expect(mockBillsQuery).toHaveBeenLastCalledWith(
      CLUB_ID,
      expect.objectContaining({ filter: 'OVERDUE' }),
    );
    // 청구 검색·필터는 주소에 싣지 않는다(관리자 콘솔 규약).
    expect(mockReplace).not.toHaveBeenCalled();
  });

  it('청구 탭 회원 검색어는 주소에 싣지 않고 조회 파라미터로만 넘긴다', async () => {
    const user = userEvent.setup();
    currentSearch = 'tab=bills';
    renderDetail();

    await user.type(screen.getByLabelText('회원 검색'), '김회원');

    expect(mockBillsQuery).toHaveBeenLastCalledWith(CLUB_ID, expect.objectContaining({ q: '김회원' }));
    // 검색만으로는 주소를 건드리지 않는다.
    expect(mockReplace).not.toHaveBeenCalled();

    // 검색어를 문 채 주소가 실제로 갱신되는 경로(기간 변경)까지 태운다 — replace 가 아예 안 일어나는 상태만
    // 단언하면 "회원명·학번이 주소에 실리지 않는다"는 약속을 사실상 검사하지 않는 셈이다.
    await user.selectOptions(screen.getByLabelText('기간'), 'PREV_SEMESTER');

    expect(mockReplace).toHaveBeenLastCalledWith(
      expect.not.stringContaining('김회원'),
      expect.anything(),
    );
    // 질의 문자열은 퍼센트 인코딩돼 실리므로 인코딩된 형태도 함께 막는다.
    expect(mockReplace).toHaveBeenLastCalledWith(
      expect.not.stringContaining(encodeURIComponent('김회원')),
      expect.anything(),
    );
  });

  it('정정된 납부는 취소선과 함께 사유·정정자를 같은 행에 적는다', () => {
    currentSearch = 'tab=payments';
    mockPaymentsQuery.mockReturnValue(
      pageSuccess([
        makePayment({
          status: 'VOIDED',
          voidReason: '금액 오기입',
          voidedByName: '박운영',
          voidedAt: '2026-07-25T02:00:00Z',
        }),
      ]),
    );

    renderDetail();

    const row = screen.getByRole('row', { name: /김회원/ });
    expect(within(row).getByText('정정됨')).toBeInTheDocument();
    // 툴팁이 아니라 눈에 보이는 텍스트 줄이어야 한다 — 터치 기기에서는 툴팁을 열 방법이 없다.
    expect(within(row).getByText(/금액 오기입 · 박운영/)).toBeInTheDocument();
    expect(within(row).getByText('30,000').className).toContain('line-through');
  });

  it('계좌 탭은 마스킹된 번호만 보여주고 고칠 수 있는 요소를 하나도 두지 않는다', () => {
    currentSearch = 'tab=account';
    renderDetail();

    const account = screen.getByRole('region', { name: '회비 계좌 정보' });
    expect(within(account).getByText('****7890')).toBeInTheDocument();
    expect(within(account).getByText(/KB국민/)).toBeInTheDocument();
    expect(within(account).getByText(/계좌 정보는 조회만 가능합니다/)).toBeInTheDocument();

    // 이 콘솔에서 계좌를 바꿀 방법이 없어야 한다 — 버튼·입력 어느 것도 두지 않는다.
    expect(within(account).queryAllByRole('button')).toHaveLength(0);
    expect(within(account).queryAllByRole('textbox')).toHaveLength(0);
    expect(within(account).queryAllByRole('combobox')).toHaveLength(0);
    // 매칭 허용 설정은 별도 콘솔로 보낸다.
    expect(within(account).getByRole('link', { name: /BANK 자동매칭 콘솔/ })).toHaveAttribute(
      'href',
      '/admin/bank-matching',
    );
  });

  it('계좌를 등록하지 않은 동아리는 빈 상태로 안내한다', () => {
    currentSearch = 'tab=account';
    mockAccountQuery.mockReturnValue(
      success(
        makeAccount({
          registered: false,
          bank: null,
          maskedAccountNumber: null,
          accountHolder: null,
          bankMatchingActive: false,
        }),
      ),
    );

    renderDetail();

    expect(screen.getByText('등록된 회비 계좌가 없습니다')).toBeInTheDocument();
    expect(screen.queryByText('****7890')).toBeNull();
  });

  it('헤더에 읽기 전용임을 상시 표시한다', () => {
    renderDetail();

    expect(screen.getByText('읽기 전용')).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: '멋쟁이사자처럼' })).toBeInTheDocument();
  });

  it('KPI 조회가 실패해도 탭은 그대로 열람할 수 있다', async () => {
    const user = userEvent.setup();
    const refetch = vi.fn();
    mockDetailQuery.mockReturnValue({
      data: undefined,
      isLoading: false,
      isSuccess: false,
      isError: true,
      refetch,
    });

    renderDetail();

    expect(screen.getByRole('alert')).toHaveTextContent('동아리 회비 현황을 불러오지 못했어요.');
    expect(screen.getByRole('tab', { name: '청구' })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '다시 시도' }));
    expect(refetch).toHaveBeenCalled();
  });

  it('주소에 기간이 없으면 이번 학기로 연다', () => {
    renderDetail();

    // 이번 학기 = from 만 묻는다(undefined 키는 요청·쿼리키에서 어차피 빠지지만 모양을 고정해 둔다).
    expect(mockDetailQuery.mock.lastCall).toStrictEqual([CLUB_ID, DEFAULT_PERIOD]);
    expect(screen.getByLabelText('기간')).toHaveValue('SEMESTER');
  });

  it('기간을 전체로 바꾸면 from/to 없이 다시 묻는다', async () => {
    const user = userEvent.setup();
    currentSearch = 'period=LAST_30D';
    const { rerender } = renderDetail();

    // 기간이 실린 옛 주소는 그 값대로 연다.
    expect(mockDetailQuery).toHaveBeenLastCalledWith(CLUB_ID, LAST_30D_PERIOD);
    expect(screen.getByLabelText('기간')).toHaveValue('LAST_30D');

    await user.selectOptions(screen.getByLabelText('기간'), 'ALL');
    rerender(<AdminFeeClubDetailPage clubId={CLUB_ID} />);

    // 전체는 기본값이 아니라 주소에 적는다 — 빼면 다음 렌더가 이번 학기로 되돌린다.
    expect(mockReplace).toHaveBeenLastCalledWith(`/admin/fees/${CLUB_ID}?period=ALL`, { scroll: false });
    expect(screen.getByLabelText('기간')).toHaveValue('ALL');
    // 조회 인자가 그대로면 쿼리키가 안 바뀌어 재요청 자체가 일어나지 않는다.
    expect(mockDetailQuery.mock.lastCall).toStrictEqual([CLUB_ID, {}]);
  });

  it('최근 30일을 고르면 주소에 실려 다시 렌더해도 30일로 남는다', async () => {
    const user = userEvent.setup();
    const { rerender } = renderDetail();

    await user.selectOptions(screen.getByLabelText('기간'), 'LAST_30D');
    rerender(<AdminFeeClubDetailPage clubId={CLUB_ID} />);

    // 기본값이 아닌 기간을 주소에서 빼면 다음 렌더가 이번 학기로 되돌린다(#1039 의 반대 방향).
    expect(mockReplace).toHaveBeenLastCalledWith(`/admin/fees/${CLUB_ID}?period=LAST_30D`, {
      scroll: false,
    });
    expect(screen.getByLabelText('기간')).toHaveValue('LAST_30D');
    expect(mockDetailQuery).toHaveBeenLastCalledWith(CLUB_ID, LAST_30D_PERIOD);
  });

  it('탭을 바꾸면 기간을 유지한 채 주소에 탭만 얹는다', async () => {
    const user = userEvent.setup();
    // 기본값에서 시작하면 탭 클릭이 기간을 초기화해도 같은 결과라 회귀를 못 잡는다 — 30일에서 시작한다.
    currentSearch = 'period=LAST_30D';
    renderDetail();

    await user.click(screen.getByRole('tab', { name: '납부' }));

    expect(mockReplace).toHaveBeenLastCalledWith(`/admin/fees/${CLUB_ID}?period=LAST_30D&tab=payments`, {
      scroll: false,
    });
    expect(screen.getByLabelText('기간')).toHaveValue('LAST_30D');
  });

  it('쓰던 감사 의견이 있으면 탭을 옮기기 전에 묻고, 기간만 바꾸면 묻지 않는다', async () => {
    const user = userEvent.setup();
    currentSearch = 'tab=comments';
    // 가드는 갈 주소를 지금 주소와 견준다 — jsdom 의 주소도 이 탭으로 맞춘다.
    window.history.replaceState(null, '', `/admin/fees/${CLUB_ID}?tab=comments`);
    renderDetail();
    await user.type(screen.getByLabelText('감사 의견 작성'), '확인이 필요합니다');

    await user.selectOptions(screen.getByLabelText('기간'), 'LAST_30D');
    expect(mockReplace).toHaveBeenCalledOnce();

    await user.click(screen.getByRole('tab', { name: '납부' }));
    const leaveDialog = await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' });
    expect(mockReplace).toHaveBeenCalledOnce();
    await user.click(within(leaveDialog).getByRole('button', { name: '취소' }));
    expect(await screen.findByLabelText('감사 의견 작성')).toHaveValue('확인이 필요합니다');

    await user.click(screen.getByRole('tab', { name: '납부' }));
    await user.click(await screen.findByRole('button', { name: '나가기' }));
    await waitFor(() => expect(mockPush).toHaveBeenCalledWith(`/admin/fees/${CLUB_ID}?tab=payments`));
  });

  it('청구 탭이 이전 목록을 유지 중이면 표를 딤 처리하고 aria-busy 로 알린다', () => {
    currentSearch = 'tab=bills';
    mockBillsQuery.mockReturnValue({ ...pageSuccess([makeBill()]), isPlaceholderData: true });

    renderDetail();

    const wrapper = screen.getByRole('table').closest('[aria-busy]');
    expect(wrapper).toHaveAttribute('aria-busy', 'true');
    expect(wrapper?.className).toContain('opacity-60');
  });

  it('납부 탭이 이전 목록을 유지 중이면 표를 딤 처리하고 aria-busy 로 알린다', () => {
    currentSearch = 'tab=payments';
    mockPaymentsQuery.mockReturnValue({ ...pageSuccess([makePayment()]), isPlaceholderData: true });

    renderDetail();

    const wrapper = screen.getByRole('table').closest('[aria-busy]');
    expect(wrapper).toHaveAttribute('aria-busy', 'true');
    expect(wrapper?.className).toContain('opacity-60');
  });
});
