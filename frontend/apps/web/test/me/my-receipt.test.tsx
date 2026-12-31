import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

import type { Receipt } from '@duing/types';

const mockUseMyFeeReceiptQuery = vi.fn();
const mockUseClubFeeReceiptQuery = vi.fn();
vi.mock('@duing/hooks', async (importOriginal) => ({
  // 날짜 유틸(formatDateKst 등) 순수 함수는 실제 구현을 그대로 쓴다.
  ...(await importOriginal<typeof import('@duing/hooks')>()),
  useMyFeeReceiptQuery: (billId: number) => mockUseMyFeeReceiptQuery(billId),
  useClubFeeReceiptQuery: (clubId: number, billId: number) => mockUseClubFeeReceiptQuery(clubId, billId),
}));
vi.mock('next/navigation', () => ({
  useParams: () => ({ clubId: '1', billId: '100' }),
}));

import LeaderReceiptPage from '@/app/manage/clubs/[clubId]/fees/[billId]/receipt/page';
import MemberReceiptPage from '@/app/me/fees/[billId]/receipt/page';

const buildReceipt = (over: Partial<Receipt> = {}): Receipt => ({
  receiptNumber: 'RCP-202607-100',
  clubName: '동아리A',
  memberName: '김회원',
  policyName: '월 회비',
  billingPeriod: '2026-07',
  billingStartDate: '2026-07-01',
  billingEndDate: '2026-07-31',
  dueDate: '2026-07-31',
  amount: 10000,
  paidTotal: 7000,
  remaining: 3000,
  paymentCount: 2,
  status: 'PARTIAL_PAID',
  issuedAt: '2026-07-15T00:00:00',
  payments: [
    { amount: 4000, method: 'CASH', paidAt: '2026-07-10T00:00:00', memo: null },
    { amount: 3000, method: 'TRANSFER', paidAt: '2026-07-12T00:00:00', memo: '이체' },
  ],
  ...over,
  // 표기 축 기본값은 저장 상태와 동일 — 표기/저장이 갈리는 케이스만 displayStatus 를 따로 준다.
  displayStatus: over.displayStatus ?? over.status ?? 'PARTIAL_PAID',
});

beforeEach(() => {
  mockUseMyFeeReceiptQuery.mockReset();
});

describe('회원 영수증 페이지', () => {
  it('영수증 번호와 납부 합계를 표시한다', () => {
    mockUseMyFeeReceiptQuery.mockReturnValue({ data: buildReceipt(), isLoading: false, isError: false });
    render(<MemberReceiptPage />);
    expect(screen.getByText('RCP-202607-100')).toBeInTheDocument();
    expect(screen.getByText('회비 납부 영수증')).toBeInTheDocument();
  });

  it('인쇄 버튼이 window.print 를 호출한다', () => {
    mockUseMyFeeReceiptQuery.mockReturnValue({ data: buildReceipt(), isLoading: false, isError: false });
    const printSpy = vi.spyOn(window, 'print').mockImplementation(() => {});
    render(<MemberReceiptPage />);
    fireEvent.click(screen.getByRole('button', { name: '인쇄 / PDF 저장' }));
    expect(printSpy).toHaveBeenCalledOnce();
    printSpy.mockRestore();
  });

  it('상태 항목은 저장 상태가 아니라 표기 축(displayStatus)을 찍는다', () => {
    // 연체 전이 배치가 늦으면 status 는 아직 PENDING 인 채로 서버 파생 표기만 OVERDUE 가 된다.
    mockUseMyFeeReceiptQuery.mockReturnValue({
      data: buildReceipt({ status: 'PENDING', displayStatus: 'OVERDUE' }),
      isLoading: false,
      isError: false,
    });
    render(<MemberReceiptPage />);
    expect(screen.getByText('연체')).toBeInTheDocument();
    expect(screen.queryByText('납부대기')).not.toBeInTheDocument();
  });

  it('발급 불가(에러)면 안내 문구와 돌아가기 링크를 표시한다', () => {
    mockUseMyFeeReceiptQuery.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    render(<MemberReceiptPage />);
    expect(screen.getByText(/영수증을 불러올 수 없어요/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '돌아가기' })).toBeInTheDocument();
  });

  it('위쪽 돌아가기는 운영진 콘솔의 모바일에서만 감춘다 — 콘솔은 모바일 헤더에 뒤로가 있다', () => {
    const loaded = { data: buildReceipt(), isLoading: false, isError: false };
    mockUseMyFeeReceiptQuery.mockReturnValue(loaded);
    mockUseClubFeeReceiptQuery.mockReturnValue(loaded);

    const { unmount } = render(<MemberReceiptPage />);
    expect(screen.getByRole('link', { name: '← 돌아가기' })).not.toHaveClass('max-md:hidden');
    unmount();

    render(<LeaderReceiptPage />);
    const back = screen.getByRole('link', { name: '← 돌아가기' });
    expect(back).toHaveClass('max-md:hidden');
    expect(back).toHaveAttribute('href', '/manage/clubs/1/fees');
  });
});
