import { screen } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AdminFeeDashboard } from '@duing/types';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

const mockFeeDashboard = vi.fn();
vi.mock('@duing/hooks', () => ({
  useAdminFeeDashboardQuery: (params: unknown) => mockFeeDashboard(params),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { AdminFeeAuditCard } from '@/app/admin/_components/home/AdminFeeAuditCard';
import { renderWithQueryClient } from '../../shared/renderWithQueryClient';

const FEE_DASHBOARD: AdminFeeDashboard = {
  clubCount: 62,
  feeUsingClubCount: 27,
  totalBilled: 10_000_000,
  totalPaid: 8_100_000,
  totalOutstanding: 1_900_000,
  totalOutstandingAllTime: 2_400_000,
  collectionRate: 81,
  openOpinionCount: 4,
  recentActivity: { since: '2026-10-28T15:00:00Z', eventCounts: { FEE_PAYMENT_RECORDED: 7, FEE_BILL_ISSUED: 3 }, newOpinionCount: 2 },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-30T12:00:00+09:00') });
  mockFeeDashboard.mockReturnValue({ data: FEE_DASHBOARD, isLoading: false, isError: false });
});

afterEach(() => {
  vi.useRealTimers();
});

const outstandingValue = () => screen.getByText('미수금').nextElementSibling;

describe('AdminFeeAuditCard', () => {
  it('대시보드를 이번 학기로 한 번만 부르고 미수금은 totalOutstandingAllTime 이다', () => {
    renderWithQueryClient(<AdminFeeAuditCard />);
    expect(mockFeeDashboard.mock.calls).toStrictEqual([[{ from: '2026-09-01' }]]);
    expect(screen.getByText('진행중 의견').nextElementSibling).toHaveTextContent('4건');
    expect(screen.getByText('오늘 회비 활동').nextElementSibling).toHaveTextContent('12건');
    expect(screen.getByText('이번 학기 수납률').nextElementSibling).toHaveTextContent('81%');
    expect(screen.getByText('미수금')).toHaveTextContent('미수금 (전체 기간)');
    expect(outstandingValue()).toHaveTextContent('2,400,000원');
    expect(screen.getByText('회비 쓰는 동아리').nextElementSibling).toHaveTextContent('27 / 62곳');
    expect(screen.getByRole('link', { name: '회비 감사' })).toHaveAttribute('href', '/admin/fees');
  });

  it('totalOutstandingAllTime 이 없으면(옛 서버) "—" 이고 이번 학기 금액으로 메우지 않는다', () => {
    mockFeeDashboard.mockReturnValue({ data: { ...FEE_DASHBOARD, totalOutstandingAllTime: undefined }, isLoading: false, isError: false });
    renderWithQueryClient(<AdminFeeAuditCard />);
    expect(outstandingValue()?.textContent).toBe('—');
    expect(screen.queryByText(/1,900,000/)).toBeNull();
  });

  it('이번 학기 청구가 없으면 수납률 0% 대신 청구 없음이라고 적고, 하나도 못 걷었으면 0% 다', () => {
    mockFeeDashboard.mockReturnValue({ data: { ...FEE_DASHBOARD, totalBilled: 0, totalPaid: 0, collectionRate: 0 }, isLoading: false, isError: false });
    const { rerender } = renderWithQueryClient(<AdminFeeAuditCard />);
    expect(screen.getByText('이번 학기 수납률').nextElementSibling?.textContent).toBe('청구 없음');

    mockFeeDashboard.mockReturnValue({ data: { ...FEE_DASHBOARD, totalPaid: 0, collectionRate: 0 }, isLoading: false, isError: false });
    rerender(<AdminFeeAuditCard />);
    expect(screen.getByText('이번 학기 수납률').nextElementSibling?.textContent).toBe('0%');
  });

  it('진행중 의견은 1건 이상일 때만 경고색이다', () => {
    const { rerender } = renderWithQueryClient(<AdminFeeAuditCard />);
    expect(screen.getByText('진행중 의견').nextElementSibling).toHaveClass('text-coral-deep');

    mockFeeDashboard.mockReturnValue({ data: { ...FEE_DASHBOARD, openOpinionCount: 0 }, isLoading: false, isError: false });
    rerender(<AdminFeeAuditCard />);
    expect(screen.getByText('진행중 의견').nextElementSibling).not.toHaveClass('text-coral-deep');
  });

  it('받지 못하면 빈 값 대신 오류 안내를 띄우고 회비 감사 링크는 남긴다', () => {
    mockFeeDashboard.mockReturnValue({ data: undefined, isLoading: false, isError: true });
    renderWithQueryClient(<AdminFeeAuditCard />);
    expect(screen.getByText('불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    expect(screen.queryByText('일부 정보를 불러오지 못했어요.')).toBeNull();
    expect(screen.getByRole('link', { name: '회비 감사' })).toBeInTheDocument();
  });

  it.each([
    ['받는 중', { data: undefined, isLoading: true, isError: false }],
    // 오프라인으로 조회가 멈추면 isLoading 은 false 지만 아직 받지 못했다 — 빈 상자 대신 로딩으로 둔다.
    ['멈춘 조회', { data: undefined, isLoading: false, isError: false }],
  ])('%s면 로딩이다', (_label, state) => {
    mockFeeDashboard.mockReturnValue(state);
    renderWithQueryClient(<AdminFeeAuditCard />);
    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
  });

  it('값이 모두 0인 성공 응답도 본문과 링크를 그린다', () => {
    mockFeeDashboard.mockReturnValue({
      data: {
        ...FEE_DASHBOARD,
        feeUsingClubCount: 0,
        totalBilled: 0,
        totalPaid: 0,
        totalOutstanding: 0,
        totalOutstandingAllTime: 0,
        collectionRate: 0,
        openOpinionCount: 0,
        recentActivity: { since: '2026-10-28T15:00:00Z', eventCounts: {}, newOpinionCount: 0 },
      },
      isLoading: false,
      isError: false,
    });
    renderWithQueryClient(<AdminFeeAuditCard />);
    expect(screen.getByText('진행중 의견').nextElementSibling).toHaveTextContent('0건');
    expect(screen.getByText('오늘 회비 활동').nextElementSibling).toHaveTextContent('0건');
    expect(outstandingValue()?.textContent).toBe('0원');
    expect(screen.getByRole('link', { name: '회비 감사' })).toBeInTheDocument();
  });
});
