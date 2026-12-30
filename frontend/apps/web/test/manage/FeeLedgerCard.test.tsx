import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import type { CashbookSummary, FeeBillSummary } from '@duing/types';

vi.mock('next/link', () => ({ default: ({ children, href, className }: { children: React.ReactNode; href: string; className?: string }) => <a href={href} className={className}>{children}</a> }));

const mockFeeSummary = vi.fn();
const mockCashbookSummary = vi.fn();
vi.mock('@duing/hooks', () => ({
  useClubFeeSummaryQuery: (clubId: number, params: unknown) => mockFeeSummary(clubId, params),
  useCashbookSummaryQuery: (clubId: number, params: unknown) => mockCashbookSummary(clubId, params),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { FeeLedgerCard } from '@/app/manage/_components/dashboard/FeeLedgerCard';
import { renderWithQueryClient } from '../shared/renderWithQueryClient';

const fee = (over: Partial<FeeBillSummary> = {}): FeeBillSummary => ({
  totalBilled: 1380000, totalPaid: 1080000, outstanding: 300000, collectionRate: 78.3, billCount: 46,
  pendingCount: 6, partialPaidCount: 0, overdueCount: 4, paidCount: 36, ...over,
});
const noBills = fee({ billCount: 0, totalBilled: 0, totalPaid: 0, outstanding: 0, collectionRate: 0, overdueCount: 0, pendingCount: 0, paidCount: 0 });
const cashbook: CashbookSummary = { totalIncome: 0, totalExpense: 0, bookBalance: 1284500 };
const success = <T,>(data: T) => ({ data, isLoading: false, isError: false });
const failure = { data: undefined, isLoading: false, isError: true };
const loading = { data: undefined, isLoading: true, isError: false };

const PARTIAL_FAILURE = '일부 정보를 불러오지 못했어요.';
const EMPTY_SEMESTER = '이번 학기 청구가 아직 없어요.';
const NEVER_ISSUED = '아직 발행된 청구가 없어요.';
/** 이번 학기(from 조건)와 전체 기간(조건 없음) 요약에 서로 다른 답을 준다. */
const answerFee = (semester: unknown, total: unknown) =>
  mockFeeSummary.mockImplementation((_clubId: number, params: object) => ('from' in params ? semester : total));
const valueOf = (label: string) => screen.getByText(label).nextElementSibling;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-30T12:00:00+09:00'));
  mockFeeSummary.mockReset();
  mockCashbookSummary.mockReset().mockReturnValue(success(cashbook));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('FeeLedgerCard', () => {
  it('수납률·"총 X / Y"는 이번 학기, 연체·미납액은 전체 기간 값', () => {
    // 기한 전 미납 = 대기 + 부분 납부 — 부분 납부를 빼먹으면 5건이 된다.
    answerFee(
      success(fee({ totalBilled: 920000, totalPaid: 720000, outstanding: 200000, overdueCount: 1, pendingCount: 2 })),
      success(fee({ collectionRate: 91.2, outstanding: 260000, pendingCount: 5, partialPaidCount: 1 })),
    );
    renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    // 이번 학기는 끝(to) 없이 시작일만 — 회비 화면과 같은 조건이다.
    expect(mockFeeSummary.mock.calls).toEqual([[7, { from: '2026-09-01' }], [7, {}]]);
    expect(mockCashbookSummary).toHaveBeenCalledWith(7, {});
    expect(screen.getByText('회비 · 장부')).toBeInTheDocument();
    expect(valueOf('이번 학기 수납률')).toHaveTextContent('78.3%');
    expect(screen.getByText('이번 학기 총 720,000원 / 920,000원')).toBeInTheDocument();
    expect(screen.queryByText('91.2%')).not.toBeInTheDocument();
    // "전체 기간 합계" 바로 아래 묶음에 연체·미납액·장부 잔액이 모두 든다.
    expect(valueOf('전체 기간 합계')).toHaveTextContent('연체4건기한 전 미납6건미납액260,000원장부 잔액1,284,500원');
    expect(screen.queryByText(/원원/)).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '회비 관리' })).toHaveAttribute('href', '/manage/clubs/7/fees');
    // 글자 높이(약 16px)만으로는 손가락으로 누르기 어렵다 — 터치 영역 44px.
    expect(screen.getByRole('link', { name: '회비 관리' })).toHaveClass('min-h-11');
  });

  it('"전체 청구 기준" 배지가 없다', () => {
    answerFee(success(fee()), success(fee()));
    renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(screen.queryByText('전체 청구 기준')).not.toBeInTheDocument();
  });

  it('이번 학기 0건이면 "이번 학기 청구가 아직 없어요."와 전체 합계', () => {
    answerFee(success(noBills), success(fee()));
    renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(screen.getByText(EMPTY_SEMESTER)).toBeInTheDocument();
    expect(screen.queryByText(/수납률|^0%$|총 /)).not.toBeInTheDocument();
    expect(valueOf('연체')).toHaveTextContent('4건');
    expect(valueOf('미납액')).toHaveTextContent('300,000원');
    expect(valueOf('장부 잔액')).toHaveTextContent('1,284,500원');
    expect(screen.queryByText(PARTIAL_FAILURE)).not.toBeInTheDocument();
  });

  it('청구 이력이 없으면 지금 문구를 보이고 장부 잔액은 남긴다', () => {
    answerFee(success(noBills), success(noBills));
    renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(screen.getByText(NEVER_ISSUED)).toBeInTheDocument();
    expect(screen.queryByText(EMPTY_SEMESTER)).not.toBeInTheDocument();
    expect(screen.queryByText('0%')).not.toBeInTheDocument();
    expect(screen.queryByText('연체')).not.toBeInTheDocument();
    expect(valueOf('장부 잔액')).toHaveTextContent('1,284,500원');
  });

  it('수납률 막대 폭은 0~100 으로 제한한다', () => {
    answerFee(success(fee({ collectionRate: 130 })), success(fee()));
    const { container } = renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(container.querySelector('[data-testid="fee-rate-bar"]')).toHaveStyle({ width: '100%' });
  });

  it('연체가 있을 때만 연체 건수를 경고 색으로 그린다', () => {
    answerFee(success(fee()), success(fee({ overdueCount: 4 })));
    const { unmount } = renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(screen.getByText('4건')).toHaveClass('text-coral-deep');
    unmount();

    answerFee(success(fee()), success(fee({ overdueCount: 0 })));
    renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(screen.getByText('0건')).not.toHaveClass('text-coral-deep');
  });

  describe('둘 중 하나만 실패하면 나머지는 보인다', () => {
    it('이번 학기 요약만 실패하면 전체 기간 합계 + 일부 실패 안내', () => {
      answerFee(failure, success(fee()));
      renderWithQueryClient(<FeeLedgerCard clubId={7} />);
      expect(valueOf('연체')).toHaveTextContent('4건');
      expect(valueOf('미납액')).toHaveTextContent('300,000원');
      expect(screen.getByText(PARTIAL_FAILURE)).toBeInTheDocument();
      expect(screen.queryByText(/이번 학기|%/)).not.toBeInTheDocument();
    });

    it('이번 학기 요약만 실패해도 전체가 0건이면 청구 이력이 없다는 문구 + 일부 실패 안내', () => {
      answerFee(failure, success(noBills));
      renderWithQueryClient(<FeeLedgerCard clubId={7} />);
      expect(screen.getByText(NEVER_ISSUED)).toBeInTheDocument();
      expect(screen.getByText(PARTIAL_FAILURE)).toBeInTheDocument();
      expect(screen.queryByText('연체')).not.toBeInTheDocument();
      expect(valueOf('장부 잔액')).toHaveTextContent('1,284,500원');
    });

    it.each([
      { name: '청구가 있으면 수납률', semester: fee(), shown: '78.3%' },
      { name: '0건이면 빈 안내', semester: noBills, shown: EMPTY_SEMESTER },
    ])('전체 기간 요약만 실패하면 이번 학기 — $name — 와 장부 잔액 + 일부 실패 안내', ({ semester, shown }) => {
      answerFee(success(semester), failure);
      renderWithQueryClient(<FeeLedgerCard clubId={7} />);
      expect(screen.getByText(shown)).toBeInTheDocument();
      expect(valueOf('장부 잔액')).toHaveTextContent('1,284,500원');
      expect(screen.getByText(PARTIAL_FAILURE)).toBeInTheDocument();
      expect(screen.queryByText('연체')).not.toBeInTheDocument();
      expect(screen.queryByText('미납액')).not.toBeInTheDocument();
    });
  });

  it('두 수납 요약이 모두 실패하면 장부 잔액 + 일부 실패 안내', () => {
    answerFee(failure, failure);
    renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(screen.getByText('1,284,500원')).toBeInTheDocument();
    expect(screen.getByText(PARTIAL_FAILURE)).toBeInTheDocument();
    expect(screen.queryByText(/이번 학기|아직/)).not.toBeInTheDocument();
  });

  it('장부만 실패하면 수납 부분 + 일부 실패 안내', () => {
    answerFee(success(fee()), success(fee()));
    mockCashbookSummary.mockReturnValue(failure);
    renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(screen.getByText('78.3%')).toBeInTheDocument();
    expect(screen.getByText('4건')).toBeInTheDocument();
    expect(screen.queryByText('장부 잔액')).not.toBeInTheDocument();
    expect(screen.getByText(PARTIAL_FAILURE)).toBeInTheDocument();
  });

  it('모두 실패하면 오류 안내', () => {
    answerFee(failure, failure);
    mockCashbookSummary.mockReturnValue(failure);
    renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(screen.getByText('불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    expect(screen.queryByText('전체 기간 합계')).not.toBeInTheDocument();
  });

  it.each([
    { name: '이번 학기 요약', semester: loading, total: success(fee()) },
    { name: '전체 기간 요약', semester: success(fee()), total: loading },
  ])('$name 이 로딩 중이면 카드 전체가 로딩', ({ semester, total }) => {
    answerFee(semester, total);
    renderWithQueryClient(<FeeLedgerCard clubId={7} />);
    expect(screen.queryByText(/원|%|건$/)).not.toBeInTheDocument();
  });
});
