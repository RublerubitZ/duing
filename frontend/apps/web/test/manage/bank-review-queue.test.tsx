import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { BankTransaction, ClubMember, FeeBill } from '@duing/types';

const mockApproveMutate = vi.fn();
// 승인 뮤테이션 진행 여부 — 부분 매칭 다이얼로그의 전송 중 통지를 검증할 때만 바꾼다.
let mockApprovePending = false;
const mockIgnoreMutate = vi.fn();
const mockUnmatchMutate = vi.fn();

// ManualMatchDialog(부원 선택 후 매칭)가 쓰는 훅들.
// 회원 목록은 고정, 청구 목록은 선택된 회원의 userId 로 분기해 돌려준다.
const manualMatchMembers: ClubMember[] = [
  {
    memberId: 1,
    userId: 42,
    name: '구승율',
    studentId: '20210001',
    role: 'MEMBER',
    joinedAt: '2026-01-01',
    major: '컴퓨터공학',
    grade: 'FRESHMAN',
    phoneMasked: '010-****-5678',
    generation: null,
    feeStatus: 'NONE',
  },
  {
    memberId: 2,
    userId: 99,
    name: '박서준',
    studentId: '20210002',
    role: 'OFFICER',
    joinedAt: '2026-01-02',
    major: '시각디자인',
    grade: 'SOPHOMORE',
    phoneMasked: '010-****-1234',
    generation: null,
    feeStatus: 'NONE',
  },
];
const mockFeeBillsByUserId = vi.fn<(userId?: number) => FeeBill[]>(() => []);
// 수동 매칭이 청구 훅에 넘기는 옵션 — 자리 채움(keepPreviousList)을 켜면 부원을 바꾼 동안 이전 부원 청구가 '적용 가능'으로 남는다(#1762).
const mockFeeBillsQueryOptions = vi.fn<(options: unknown) => void>();

// status 필터별로 다른 페이지를 돌려준다
// (PENDING=검토 큐, [AUTO_MATCHED, MANUAL_MATCHED]=매칭 내역 — 자동·수동을 한 번에 조회한다).
const mockPendingContent = vi.fn<() => BankTransaction[]>(() => []);
const mockAutoMatchedContent = vi.fn<() => BankTransaction[]>(() => []);
const mockManualMatchedContent = vi.fn<() => BankTransaction[]>(() => []);

// PENDING 조회를 에러 상태로 강제하기 위한 훅. null 이면 정상 데이터 응답.
const mockPendingError = vi.fn<(page: number) => unknown | null>(() => null);
const PAGE_SIZE = 20;

vi.mock('@duing/hooks', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useBankTransactionsQuery: (clubId: number, params: { status?: string | string[]; page?: number }) => {
    void clubId;
    const page = params.page ?? 0;
    const isMatchedQuery = Array.isArray(params.status);
    const pendingError = isMatchedQuery ? null : mockPendingError(page);
    if (pendingError !== null) {
      return { data: undefined, isLoading: false, isError: true, error: pendingError };
    }
    const all = isMatchedQuery ? [...mockAutoMatchedContent(), ...mockManualMatchedContent()] : mockPendingContent();
    const totalPages = Math.ceil(all.length / PAGE_SIZE);
    return {
      data: {
        content: all.slice(page * PAGE_SIZE, (page + 1) * PAGE_SIZE),
        page,
        size: PAGE_SIZE,
        totalElements: all.length,
        totalPages,
        hasNext: page + 1 < totalPages,
      },
      isLoading: false,
      isError: false,
      error: null,
      fetchStatus: 'idle',
    };
  },
  useApproveMatchMutation: () => ({ mutate: mockApproveMutate, isPending: mockApprovePending, error: null }),
  useIgnoreTransactionMutation: () => ({ mutate: mockIgnoreMutate, isPending: false, error: null }),
  useUnmatchTransactionMutation: () => ({ mutate: mockUnmatchMutate, isPending: false, error: null }),
  useClubMembersQuery: (clubId: number) => {
    void clubId;
    return { data: manualMatchMembers, isLoading: false };
  },
  useClubFeeBillsQuery: (clubId: number, params: { userId?: number }, options?: unknown) => {
    void clubId;
    mockFeeBillsQueryOptions(options);
    const content = mockFeeBillsByUserId(params.userId);
    return {
      data: { content, page: 0, size: 50, totalElements: content.length, totalPages: 1, hasNext: false },
      isLoading: false,
    };
  },
}));

// 무시 뮤테이션이 특정 에러로 실패하도록 강제하기 위한 헬퍼.
// .mutate(txId, { onSuccess, onError }) 호출부의 onError 콜백을 주어진 에러로 호출한다.
function makeIgnoreRejectWith(error: unknown): void {
  mockIgnoreMutate.mockImplementation(
    (_txId: number, options?: { onError?: (error: unknown) => void }) => {
      options?.onError?.(error);
    },
  );
}

const mockAddToast = vi.fn();
vi.mock('@/app/_components/toast/ToastProvider', () => ({
  useToast: () => ({ addToast: mockAddToast }),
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

import { BankReviewQueue } from '@/app/manage/clubs/[clubId]/fees/_components/BankReviewQueue';

const pendingWithCandidate: BankTransaction = {
  id: 501,
  transactionAt: '2026-06-15T09:30:00',
  amount: 30000,
  counterparty: '김민지',
  transactionType: 'DEPOSIT',
  matchStatus: 'PENDING',
  matchedFeeBillId: null,
  candidates: [
    {
      feeBillId: 901,
      userId: 42,
      memberName: '김민지',
      billingPeriod: '2026-06',
      dueDate: '2026-06-30',
      remaining: 30000,
    },
  ],
  matchedMemberName: null,
  matchedBillingPeriod: null,
};

const pendingNoCandidate: BankTransaction = {
  id: 502,
  transactionAt: '2026-06-16T10:00:00',
  amount: 5000,
  counterparty: null,
  transactionType: 'DEPOSIT',
  matchStatus: 'PENDING',
  matchedFeeBillId: null,
  candidates: [],
  matchedMemberName: null,
  matchedBillingPeriod: null,
};

const buildFeeBill = (over: Partial<FeeBill> = {}): FeeBill => ({
  id: 700,
  clubId: 1,
  userId: 42,
  feePolicyId: 7,
  amount: 10000,
  billingPeriod: '2026-06',
  billingStartDate: '2026-06-01',
  billingEndDate: '2026-06-30',
  dueDate: '2026-06-30',
  status: 'PENDING',
  paidAmount: 0,
  remainingAmount: 10000,
  ...over,
  // 표기 축 기본값은 저장 상태와 동일 — 표기/저장이 갈리는 케이스만 displayStatus 를 따로 준다.
  displayStatus: over.displayStatus ?? over.status ?? 'PENDING',
});

describe('BankReviewQueue', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockPendingContent.mockReturnValue([]);
    mockAutoMatchedContent.mockReturnValue([]);
    mockManualMatchedContent.mockReturnValue([]);
    mockPendingError.mockReturnValue(null);
    mockFeeBillsByUserId.mockReturnValue([]);
    mockApprovePending = false;
  });

  it('검토 대기 입금과 후보 청구 행을 렌더링한다', () => {
    mockPendingContent.mockReturnValue([pendingWithCandidate]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText('30,000원')).toBeInTheDocument();
    expect(screen.getByText(/입금시각 2026\.06\.15 09:30 · 김민지/)).toBeInTheDocument();
    expect(screen.getByText(/김민지 ·/)).toHaveTextContent('김민지 · 2026-06');
    expect(screen.getByText('잔액 30,000원')).toBeInTheDocument();
  });

  it('[승인] 클릭 시 {txId, feeBillId} 로 승인 뮤테이션을 호출한다', async () => {
    const user = userEvent.setup();
    mockPendingContent.mockReturnValue([pendingWithCandidate]);
    render(<BankReviewQueue clubId={1} />);

    await user.click(screen.getByRole('button', { name: '승인' }));

    await waitFor(() => expect(mockApproveMutate).toHaveBeenCalled());
    const [payload] = mockApproveMutate.mock.calls[0] as [Record<string, unknown>];
    expect(payload).toEqual({ txId: 501, feeBillId: 901 });
  });

  it('[무시] 확인 시 거래 id 로 무시 뮤테이션을 호출한다', async () => {
    const user = userEvent.setup();
    mockPendingContent.mockReturnValue([pendingWithCandidate]);
    render(<BankReviewQueue clubId={1} />);

    await user.click(screen.getByRole('button', { name: '무시' }));
    const dialog = await screen.findByRole('dialog', { name: '거래 무시' });
    expect(dialog).toHaveAccessibleDescription(/되돌릴 수 없습니다/);
    await user.click(within(dialog).getByRole('button', { name: '무시' }));

    await waitFor(() => expect(mockIgnoreMutate).toHaveBeenCalled());
    const [txId] = mockIgnoreMutate.mock.calls[0] as [number];
    expect(txId).toBe(501);
  });

  it('후보가 없는 입금은 안내 문구와 [무시]만 노출한다(승인 버튼 없음)', () => {
    mockPendingContent.mockReturnValue([pendingNoCandidate]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText('일치하는 청구가 없습니다')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '승인' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '무시' })).toBeInTheDocument();
  });

  it('검토 대기 입금이 있으면 이미 납부 기록을 남긴 입금은 무시하라고 안내한다', () => {
    mockPendingContent.mockReturnValue([pendingWithCandidate]);
    render(<BankReviewQueue clubId={1} />);
    expect(screen.getByText(/‘납부 기록’을 남긴 입금이면 승인·매칭하지 말고 ‘무시’를/)).toBeInTheDocument();
  });

  it('검토 대기가 없으면 빈 상태 안내를 노출한다', () => {
    render(<BankReviewQueue clubId={1} />);
    expect(screen.getByText('검토할 입금 거래가 없습니다.')).toBeInTheDocument();
    expect(screen.queryByText(/‘납부 기록’을 남긴 입금이면 승인·매칭하지 말고 ‘무시’를/)).not.toBeInTheDocument();
  });

  it('검토 대기 조회가 실패하면 빈 상태 대신 오류 안내를 노출한다', () => {
    mockPendingError.mockReturnValue(new MockApiError(500, 'internal'));
    render(<BankReviewQueue clubId={1} />);

    expect(
      screen.getByText('거래를 불러오지 못했어요. 잠시 후 다시 시도해 주세요.'),
    ).toBeInTheDocument();
    expect(screen.queryByText('검토할 입금 거래가 없습니다.')).not.toBeInTheDocument();
  });

  it('동아리를 떠난 부원의 후보 청구는 청구 탭과 같은 번호로 구분해 보여준다', () => {
    mockPendingContent.mockReturnValue([
      {
        ...pendingWithCandidate,
        candidates: pendingWithCandidate.candidates.map((candidate) => ({ ...candidate, memberName: null })),
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText(/탈퇴한 부원 #42/)).toHaveTextContent('탈퇴한 부원 #42 · 2026-06');
  });

  it('동아리를 떠난 부원의 이름이 오면 후보에 이름과 "나간 부원"을 보이고, 지금 부원에게는 붙이지 않는다', () => {
    const [candidate] = pendingWithCandidate.candidates;
    if (!candidate) throw new Error('후보가 없습니다');
    mockPendingContent.mockReturnValue([
      {
        ...pendingWithCandidate,
        candidates: [
          { ...candidate, memberName: '김민지', formerMemberName: null },
          { ...candidate, feeBillId: 902, userId: 77, memberName: null, formerMemberName: '문태윤' },
        ],
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText(/^김민지 ·/)).toHaveTextContent('김민지 · 2026-06');
    expect(screen.getByText(/문태윤/)).toHaveTextContent('문태윤 나간 부원 · 2026-06');
    expect(screen.getAllByText('나간 부원')).toHaveLength(1);
  });

  describe('검토 대기가 한 페이지를 넘을 때', () => {
    // 1원부터 21원까지 — 금액이 곧 순번이다.
    const deposits = Array.from({ length: PAGE_SIZE + 1 }, (_, index) => ({
      ...pendingNoCandidate,
      id: 1000 + index,
      amount: index + 1,
    }));

    it('전체 건수를 보이고 다음 페이지로 나머지를 연다', async () => {
      mockPendingContent.mockReturnValue(deposits);
      render(<BankReviewQueue clubId={1} />);
      expect(screen.getByText('1–20 / 21건')).toBeInTheDocument();
      expect(screen.queryByText('21원')).not.toBeInTheDocument();

      await userEvent.setup().click(screen.getByRole('button', { name: '다음' }));

      expect(screen.getByText('21원')).toBeInTheDocument();
      expect(screen.queryByText('1원')).not.toBeInTheDocument();
    });

    it('마지막 페이지의 거래를 모두 처리하면 남은 마지막 페이지로 돌아간다', async () => {
      mockPendingContent.mockReturnValue(deposits);
      const { rerender } = render(<BankReviewQueue clubId={1} />);
      await userEvent.setup().click(screen.getByRole('button', { name: '다음' }));

      mockPendingContent.mockReturnValue(deposits.slice(0, PAGE_SIZE));
      rerender(<BankReviewQueue clubId={1} />);

      expect(await screen.findByText('1원')).toBeInTheDocument();
      expect(screen.queryByText('검토할 입금 거래가 없습니다.')).not.toBeInTheDocument();
    });

    it('다음 페이지 조회가 실패하면 첫 페이지로 돌아갈 수 있다', async () => {
      const user = userEvent.setup();
      mockPendingContent.mockReturnValue(deposits);
      // 실제 조회처럼 같은 실패는 다시 그려도 같은 오류 객체다.
      const nextPageError = new MockApiError(500, 'internal');
      mockPendingError.mockImplementation((page) => (page > 0 ? nextPageError : null));
      render(<BankReviewQueue clubId={1} />);
      await user.click(screen.getByRole('button', { name: '다음' }));

      await user.click(screen.getByRole('button', { name: '첫 페이지로' }));

      expect(screen.getByText('1원')).toBeInTheDocument();
    });
  });

  it('매칭 내역(자동매칭)의 [매칭취소] 확인 시 거래 id 로 해제 뮤테이션을 호출한다', async () => {
    const user = userEvent.setup();
    mockAutoMatchedContent.mockReturnValue([
      {
        id: 777,
        transactionAt: '2026-06-10T08:00:00',
        amount: 12000,
        counterparty: '박두잉',
        transactionType: 'DEPOSIT',
        matchStatus: 'AUTO_MATCHED',
        matchedFeeBillId: 1001,
        candidates: [],
        matchedMemberName: '박두잉',
        matchedBillingPeriod: '2026-06',
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    await user.click(screen.getByRole('button', { name: '매칭취소' }));
    const dialog = await screen.findByRole('dialog', { name: '매칭 취소' });
    await user.click(within(dialog).getByRole('button', { name: '매칭 취소' }));

    await waitFor(() => expect(mockUnmatchMutate).toHaveBeenCalled());
    const [txId] = mockUnmatchMutate.mock.calls[0] as [number];
    expect(txId).toBe(777);
  });

  it('수동 매칭(MANUAL_MATCHED) 거래도 매칭 내역에 노출되어 [매칭취소]로 해제할 수 있다', async () => {
    const user = userEvent.setup();
    mockManualMatchedContent.mockReturnValue([
      {
        id: 888,
        transactionAt: '2026-06-12T07:00:00',
        amount: 25000,
        counterparty: '이수동',
        transactionType: 'DEPOSIT',
        matchStatus: 'MANUAL_MATCHED',
        matchedFeeBillId: 2002,
        candidates: [],
        matchedMemberName: '이수동',
        matchedBillingPeriod: '2026-06',
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText('25,000원')).toBeInTheDocument();
    expect(screen.getByText(/입금자 이수동 → 매칭 이수동 · 2026-06/)).toBeInTheDocument();
    expect(screen.getByText(/입금시각 2026\.06\.12 07:00/)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '매칭취소' }));
    const dialog = await screen.findByRole('dialog', { name: '매칭 취소' });
    await user.click(within(dialog).getByRole('button', { name: '매칭 취소' }));

    await waitFor(() => expect(mockUnmatchMutate).toHaveBeenCalled());
    const [txId] = mockUnmatchMutate.mock.calls[0] as [number];
    expect(txId).toBe(888);
  });

  it('자동·수동 매칭이 모두 있으면 한 매칭 내역에 합쳐 노출한다', () => {
    mockAutoMatchedContent.mockReturnValue([
      {
        id: 777,
        transactionAt: '2026-06-10T08:00:00',
        amount: 12000,
        counterparty: '박두잉',
        transactionType: 'DEPOSIT',
        matchStatus: 'AUTO_MATCHED',
        matchedFeeBillId: 1001,
        candidates: [],
        matchedMemberName: '박두잉',
        matchedBillingPeriod: '2026-06',
      },
    ]);
    mockManualMatchedContent.mockReturnValue([
      {
        id: 888,
        transactionAt: '2026-06-12T07:00:00',
        amount: 25000,
        counterparty: '이수동',
        transactionType: 'DEPOSIT',
        matchStatus: 'MANUAL_MATCHED',
        matchedFeeBillId: 2002,
        candidates: [],
        matchedMemberName: '이수동',
        matchedBillingPeriod: '2026-06',
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText('12,000원')).toBeInTheDocument();
    expect(screen.getByText('25,000원')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: '매칭취소' })).toHaveLength(2);
    expect(screen.queryByText('매칭된 거래가 없습니다.')).not.toBeInTheDocument();
  });

  it('매칭 내역에 입금자명과 매칭 회원명을 함께 노출하고, 두 이름이 다르면 불일치 경고를 띄운다', () => {
    mockAutoMatchedContent.mockReturnValue([
      {
        id: 999,
        transactionAt: '2026-06-13T09:00:00',
        amount: 10000,
        counterparty: '이승민',
        transactionType: 'DEPOSIT',
        matchStatus: 'AUTO_MATCHED',
        matchedFeeBillId: 3003,
        candidates: [],
        matchedMemberName: '구승율',
        matchedBillingPeriod: '2026-07',
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText(/입금자 이승민 → 매칭 구승율 · 2026-07/)).toBeInTheDocument();
    expect(screen.getByText('입금자명 불일치 — 확인 필요')).toBeInTheDocument();
  });

  it('입금자명이 매칭 회원명과 같으면 불일치 경고를 띄우지 않는다', () => {
    mockAutoMatchedContent.mockReturnValue([
      {
        id: 1010,
        transactionAt: '2026-06-13T09:00:00',
        amount: 10000,
        counterparty: '구승율',
        transactionType: 'DEPOSIT',
        matchStatus: 'AUTO_MATCHED',
        matchedFeeBillId: 4004,
        candidates: [],
        matchedMemberName: '구승율',
        matchedBillingPeriod: '2026-07',
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText(/입금자 구승율 → 매칭 구승율 · 2026-07/)).toBeInTheDocument();
    expect(screen.queryByText('입금자명 불일치 — 확인 필요')).not.toBeInTheDocument();
  });

  it('나간 부원의 매칭은 이름과 "나간 부원"을 보이되, 입금자명이 달라도 불일치 경고를 새로 띄우지 않는다', () => {
    mockAutoMatchedContent.mockReturnValue([
      {
        id: 1012,
        transactionAt: '2026-06-13T09:00:00',
        amount: 10000,
        counterparty: '이승민',
        transactionType: 'DEPOSIT',
        matchStatus: 'AUTO_MATCHED',
        matchedFeeBillId: 4006,
        candidates: [],
        matchedMemberName: null,
        matchedFormerMemberName: '문태윤',
        matchedBillingPeriod: '2026-07',
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText(/입금자 이승민/)).toHaveTextContent('입금자 이승민 → 매칭 문태윤 나간 부원 · 2026-07');
    expect(screen.queryByText('입금자명 불일치 — 확인 필요')).not.toBeInTheDocument();
  });

  it('매칭된 부원의 이름이 어느 쪽으로도 오지 않으면 지금처럼 "—"로 보인다', () => {
    mockAutoMatchedContent.mockReturnValue([
      {
        id: 1013,
        transactionAt: '2026-06-13T09:00:00',
        amount: 10000,
        counterparty: '이승민',
        transactionType: 'DEPOSIT',
        matchStatus: 'AUTO_MATCHED',
        matchedFeeBillId: 4007,
        candidates: [],
        matchedMemberName: null,
        matchedBillingPeriod: '2026-07',
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText('입금자 이승민 → 매칭 — · 2026-07')).toBeInTheDocument();
    expect(screen.queryByText('나간 부원')).not.toBeInTheDocument();
  });

  it('입금자명이 없으면(NH/우리) 매칭 회원명만 노출하고 불일치 경고를 띄우지 않는다', () => {
    mockAutoMatchedContent.mockReturnValue([
      {
        id: 1111,
        transactionAt: '2026-06-13T09:00:00',
        amount: 10000,
        counterparty: null,
        transactionType: 'DEPOSIT',
        matchStatus: 'AUTO_MATCHED',
        matchedFeeBillId: 5005,
        candidates: [],
        matchedMemberName: '구승율',
        matchedBillingPeriod: '2026-07',
      },
    ]);
    render(<BankReviewQueue clubId={1} />);

    expect(screen.getByText(/매칭 구승율 · 2026-07/)).toBeInTheDocument();
    expect(screen.queryByText(/입금자/)).not.toBeInTheDocument();
    expect(screen.queryByText('입금자명 불일치 — 확인 필요')).not.toBeInTheDocument();
  });

  it('[무시]가 409(이미 처리됨)로 실패하면 친절한 안내 토스트를 노출한다', async () => {
    const user = userEvent.setup();
    mockPendingContent.mockReturnValue([pendingWithCandidate]);
    makeIgnoreRejectWith(new MockApiError(409, '이미 매칭된 거래입니다'));
    render(<BankReviewQueue clubId={1} />);

    await user.click(screen.getByRole('button', { name: '무시' }));
    const dialog = await screen.findByRole('dialog', { name: '거래 무시' });
    await user.click(within(dialog).getByRole('button', { name: '무시' }));

    await waitFor(() =>
      expect(mockAddToast).toHaveBeenCalledWith(
        '이미 처리된 거래예요. 목록을 새로고침했어요.',
        { variant: 'error' },
      ),
    );
  });

  describe('부원 선택 후 매칭(부분 매칭)', () => {
    // 입금액(5,000)에 정확히 맞는 후보가 없는 PENDING 거래로 부분 매칭 경로를 검증한다.
    const partialDeposit: BankTransaction = {
      id: 601,
      transactionAt: '2026-06-16T11:00:00',
      amount: 5000,
      counterparty: '구승율',
      transactionType: 'DEPOSIT',
      matchStatus: 'PENDING',
      matchedFeeBillId: null,
      candidates: [],
      matchedMemberName: null,
      matchedBillingPeriod: null,
    };

    async function openDialogAndSelectMember(memberName: string) {
      const user = userEvent.setup();
      mockPendingContent.mockReturnValue([partialDeposit]);
      render(<BankReviewQueue clubId={1} />);

      await user.click(screen.getByRole('button', { name: '부원 선택 후 매칭' }));
      const dialog = await screen.findByRole('dialog');

      // counterparty 로 검색어가 미리 채워져 있으므로 비우고 원하는 회원으로 검색한다.
      const searchInput = within(dialog).getByRole('textbox', { name: '부원 검색' });
      await user.clear(searchInput);
      await user.type(searchInput, memberName);
      await user.click(within(dialog).getByRole('button', { name: new RegExp(memberName) }));

      return { user, dialog };
    }

    it('회원을 검색·선택하면 적용 가능한 미납 청구(잔액 ≥ 입금액)만 노출하고, 잔액<입금액 청구는 제외한다', async () => {
      // 잔액 10,000(적용 가능) / 잔액 3,000(입금 5,000 미만 → 제외) / 완납(제외).
      mockFeeBillsByUserId.mockImplementation((userId) =>
        userId === 42
          ? [
              buildFeeBill({ id: 700, billingPeriod: '2026-06', remainingAmount: 10000, status: 'PENDING' }),
              buildFeeBill({ id: 701, billingPeriod: '2026-05', remainingAmount: 3000, status: 'PARTIAL_PAID', paidAmount: 7000 }),
              buildFeeBill({ id: 702, billingPeriod: '2026-04', remainingAmount: 0, status: 'PAID', paidAmount: 10000 }),
            ]
          : [],
      );

      const { dialog } = await openDialogAndSelectMember('구승율');

      expect(within(dialog).getByText(/2026-06 · 잔액 10,000원/)).toBeInTheDocument();
      expect(within(dialog).queryByText(/2026-05/)).not.toBeInTheDocument();
      expect(within(dialog).queryByText(/2026-04/)).not.toBeInTheDocument();
      expect(within(dialog).getAllByRole('button', { name: '이 청구에 적용' })).toHaveLength(1);
      // 회귀 가드: 수동 매칭은 자리 채움 옵션을 넘기지 않는다.
      expect(mockFeeBillsQueryOptions).toHaveBeenCalled();
      expect(mockFeeBillsQueryOptions.mock.calls.every(([options]) => options === undefined)).toBe(true);
    });

    it('[이 청구에 적용] 클릭 시 {txId, feeBillId} 로 승인 뮤테이션을 호출한다', async () => {
      mockFeeBillsByUserId.mockImplementation((userId) =>
        userId === 42
          ? [buildFeeBill({ id: 700, billingPeriod: '2026-06', remainingAmount: 10000 })]
          : [],
      );

      const { user, dialog } = await openDialogAndSelectMember('구승율');
      await user.click(within(dialog).getByRole('button', { name: '이 청구에 적용' }));

      await waitFor(() => expect(mockApproveMutate).toHaveBeenCalled());
      const [payload] = mockApproveMutate.mock.calls[0] as [Record<string, unknown>];
      expect(payload).toEqual({ txId: 601, feeBillId: 700 });
    });

    it('적용 가능한 미납 청구가 없으면 안내 문구를 노출한다', async () => {
      // 잔액(2,000)이 입금액(5,000)보다 작아 적용 불가 → 빈 안내.
      mockFeeBillsByUserId.mockImplementation((userId) =>
        userId === 99
          ? [buildFeeBill({ id: 800, userId: 99, remainingAmount: 2000, status: 'PARTIAL_PAID', paidAmount: 8000 })]
          : [],
      );

      const { dialog } = await openDialogAndSelectMember('박서준');

      expect(
        within(dialog).getByText(/적용 가능한 미납 청구가 없어요/),
      ).toBeInTheDocument();
      expect(within(dialog).queryByRole('button', { name: '이 청구에 적용' })).not.toBeInTheDocument();
    });

    // 스피너 svg 는 aria-hidden 이라, 전송 중 통지는 버튼 밖 sr-only role="status" 리전이 맡는다(#914).
    it('적용 요청이 진행 중이면 보조기술에 "입금 적용 중" 상태를 알린다', async () => {
      const user = userEvent.setup();
      mockPendingContent.mockReturnValue([partialDeposit]);
      render(<BankReviewQueue clubId={1} />);
      await user.click(screen.getByRole('button', { name: '부원 선택 후 매칭' }));
      const dialog = await screen.findByRole('dialog');
      // 열기 버튼은 승인 진행 중에 막히므로, 다이얼로그가 열린 뒤 진행 중으로 바꾸고 입력으로 다시 렌더한다.
      expect(within(dialog).getByRole('status')).toBeEmptyDOMElement();

      mockApprovePending = true;
      await user.type(within(dialog).getByRole('textbox', { name: '부원 검색' }), '구');

      expect(within(dialog).getByRole('status')).toHaveTextContent('입금 적용 중');
    });
  });
});
