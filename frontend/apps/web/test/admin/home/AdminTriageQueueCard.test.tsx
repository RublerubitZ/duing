import { fireEvent, screen, within } from '@testing-library/react';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: { href: string; children: ReactNode; className?: string }) => (
    <a href={href} className={className}>{children}</a>
  ),
}));

const mockQueue = vi.fn();
const mockCounts = vi.fn();
vi.mock('@duing/hooks', () => ({
  ADMIN_TRIAGE_QUEUE_LIMIT: 10,
  useAdminTriageQueue: () => mockQueue(),
  useAdminPendingCountsQuery: () => mockCounts(),
}) satisfies Partial<Record<keyof typeof import('@duing/hooks'), unknown>>);

import { AdminTriageQueueCard } from '@/app/admin/_components/home/AdminTriageQueueCard';
import { renderWithQueryClient } from '../../shared/renderWithQueryClient';
import {
  CLUB_ITEM,
  INACTIVE_CLUB_ITEM,
  NOW_ISO,
  PENDING_COUNTS,
  PENDING_COUNTS_WITH_INACTIVE_CLUB,
  PROMOTION_ITEM,
  REPORT_ITEM,
  readyArea,
  triageQueue,
} from './adminHome.data';

const NO_CLUB_APPROVAL = { ...PENDING_COUNTS, clubApproval: 0 };
// 오래된 순으로 이미 합쳐진 신고 행 n건 — 페이지 경계를 보는 데만 쓴다.
const reportRows = (count: number) =>
  Array.from({ length: count }, (_, index) => ({
    ...REPORT_ITEM,
    id: index + 1,
    targetLabel: `신고 대상 ${index + 1}`,
    waitingSince: new Date(Date.UTC(2026, 9, 1, index)).toISOString(),
  }));
const rowLinks = () => screen.getAllByRole('link').map((link) => link.getAttribute('href'));

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(NOW_ISO));
  mockCounts.mockReturnValue({ data: PENDING_COUNTS, isError: false });
  mockQueue.mockReturnValue(triageQueue({ items: [REPORT_ITEM, PROMOTION_ITEM] }));
});
afterEach(() => {
  vi.useRealTimers();
});

describe('AdminTriageQueueCard', () => {
  it('오래 기다린 순 행마다 링크 하나로 처리 화면에 가고, 요약 줄에 정렬 기준·전체 건수를 쓴다', () => {
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByRole('heading', { name: '처리 대기열' })).toBeInTheDocument();
    expect(screen.getByText('오래 기다린 순 · 전체 28건')).toBeInTheDocument();

    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(3);
    expect(within(rows[0]!).getAllByRole('link')).toHaveLength(1);
    expect(within(rows[0]!).getByRole('link')).toHaveAttribute('href', '/admin/reports/1');
    expect(within(rows[0]!).getByText('신고')).toHaveClass('text-coral-deep');
    expect(within(rows[1]!).getByText('홍보 요청')).not.toHaveClass('text-coral-deep');
    expect(rows[0]).toHaveTextContent('9일');
    expect(rows[0]).toHaveTextContent('신고 검토');
    expect(within(rows[1]!).getByRole('link')).toHaveAttribute('href', '/admin/promotion-requests/5');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('동아리 승인을 대기열 행으로 못 넣었으면 건수만 아는 맨 아래 한 줄로, 승인 대기가 있을 때만 둔다', () => {
    const { rerender } = renderWithQueryClient(<AdminTriageQueueCard />);
    const rows = screen.getAllByRole('listitem');
    expect(rows.at(-1)).toHaveTextContent('승인 대기 3건');
    expect(rows.at(-1)).toHaveTextContent('신청 시각을 알 수 없어요');
    expect(within(rows.at(-1)!).getByRole('link')).toHaveAttribute('href', '/admin/clubs');

    mockCounts.mockReturnValue({ data: NO_CLUB_APPROVAL, isError: false });
    rerender(<AdminTriageQueueCard />);
    expect(screen.queryByText(/승인 대기/)).toBeNull();
  });

  it('승인 대기 동아리는 시각 순 행으로 들어가고, 그러면 건수만 아는 맨 아래 줄은 없다', () => {
    mockQueue.mockReturnValue(
      triageQueue({ items: [CLUB_ITEM, REPORT_ITEM], areas: { ...triageQueue().areas, CLUB_APPROVAL: readyArea(CLUB_ITEM.waitingSince) } }),
    );
    renderWithQueryClient(<AdminTriageQueueCard />);
    const clubRow = screen.getAllByRole('listitem')[0]!;
    expect(within(clubRow).getByText('동아리 승인')).toBeInTheDocument();
    expect(clubRow).toHaveTextContent('새 동아리');
    expect(clubRow).toHaveTextContent('승인 대기');
    expect(within(clubRow).getByRole('link')).toHaveAttribute('href', '/admin/clubs');
    expect(screen.queryByText('신청 시각을 알 수 없어요')).toBeNull();
  });

  it('승인 대기 목록을 받지 못하면 건수만 아는 맨 아래 줄로 승인 대기를 남기고 일부 실패를 알린다', () => {
    mockQueue.mockReturnValue(
      triageQueue({ items: [REPORT_ITEM], isError: true, areas: { ...triageQueue().areas, CLUB_APPROVAL: { status: 'error', rowCount: 0, oldestWaitingSince: null } } }),
    );
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByText('승인 대기 3건')).toBeInTheDocument();
    expect(screen.getByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
  });

  it('대기열 행이 없어도 건수만 아는 승인 대기 줄이 있으면 빈 안내를 띄우지 않는다', () => {
    mockQueue.mockReturnValue(triageQueue());
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByText('승인 대기 3건')).toBeInTheDocument();
    expect(screen.queryByText('처리할 대기 건이 없어요')).toBeNull();
  });

  it('대기 건이 없으면 빈 안내를 띄운다', () => {
    mockCounts.mockReturnValue({ data: NO_CLUB_APPROVAL, isError: false });
    mockQueue.mockReturnValue(triageQueue());
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByText('처리할 대기 건이 없어요')).toBeInTheDocument();
  });

  it('목록을 받는 중이면 로딩이다', () => {
    mockQueue.mockReturnValue(triageQueue({ isLoading: true }));
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
  });

  it('건수를 먼저 알면 행이 올 자리를 잡아 두고, 다 받거나 건수가 없으면 잡지 않는다', () => {
    const card = () => document.querySelector<HTMLElement>('[data-pagination-anchor]')!;
    const showLoading = (totalPendingCount: number | null) => {
      mockQueue.mockReturnValue(triageQueue({ isLoading: true }));
      mockCounts.mockReturnValue({
        data: totalPendingCount === null ? undefined : { ...PENDING_COUNTS, totalPendingCount },
        isError: totalPendingCount === null,
      });
    };

    showLoading(3);
    const { rerender } = renderWithQueryClient(<AdminTriageQueueCard />);
    expect(card().style.minHeight).toBe('248px');
    showLoading(28); // 한 페이지(10행)와 페이지 버튼까지만
    rerender(<AdminTriageQueueCard />);
    expect(card().style.minHeight).toBe('684px');
    for (const unknownCount of [0, null]) {
      showLoading(unknownCount);
      rerender(<AdminTriageQueueCard />);
      expect(card().style.minHeight).toBe('');
    }

    mockCounts.mockReturnValue({ data: PENDING_COUNTS, isError: false });
    mockQueue.mockReturnValue(triageQueue({ items: [REPORT_ITEM] }));
    rerender(<AdminTriageQueueCard />);
    expect(card().style.minHeight).toBe('');
  });

  it('목록이 먼저 0행으로 끝나도 건수(동아리 승인 줄)를 받기 전에는 "없어요"를 띄우지 않는다', () => {
    mockCounts.mockReturnValue({ data: undefined, isError: false });
    mockQueue.mockReturnValue(triageQueue());
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByRole('status', { name: '불러오는 중' })).toBeInTheDocument();
    expect(screen.queryByText('처리할 대기 건이 없어요')).toBeNull();
  });

  it('일부 영역이 실패하면 받은 행은 두고 일부 실패를 알린다', () => {
    mockQueue.mockReturnValue(triageQueue({ items: [REPORT_ITEM], isError: true }));
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByRole('link', { name: /신고 검토/ })).toBeInTheDocument();
    expect(screen.getByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
  });

  it('건수를 받지 못하면 요약에서 전체 건수를 빼고 일부 실패를 알린다', () => {
    mockCounts.mockReturnValue({ data: undefined, isError: true });
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByText('오래 기다린 순')).toBeInTheDocument();
    expect(screen.getByText('일부 정보를 불러오지 못했어요.')).toBeInTheDocument();
  });

  it('모두 실패해 비었으면 빈 안내 대신 오류 안내를 띄운다', () => {
    mockCounts.mockReturnValue({ data: undefined, isError: true });
    mockQueue.mockReturnValue(triageQueue({ isError: true }));
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByText('불러오지 못했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    expect(screen.queryByText('처리할 대기 건이 없어요')).toBeNull();
  });

  it('긴 대상 이름·칩·처리 문구가 좁은 폭에서 줄을 바꾼다', () => {
    renderWithQueryClient(<AdminTriageQueueCard />);
    const reportRow = screen.getAllByRole('listitem')[0]!;
    expect(within(reportRow).getByText(/아주 긴 이름의 중앙동아리/)).toHaveClass('min-w-0', 'break-words', 'break-keep');
    const chip = within(reportRow).getByText('9일');
    expect(chip).toHaveClass('max-w-full', 'break-keep');
    expect(chip.parentElement).toHaveClass('ml-auto', 'flex', 'flex-wrap', 'justify-end');
    expect(chip.parentElement).not.toHaveClass('shrink-0');
  });

  it('운영 중단 미결 행은 동아리 이름·남은 건수(0건 쪽 생략)·미결 정리로 동아리 목록의 미결 정리 필요 탭에 간다', () => {
    mockQueue.mockReturnValue(triageQueue({ items: [INACTIVE_CLUB_ITEM], areas: { ...triageQueue().areas, INACTIVE_CLUB: readyArea(INACTIVE_CLUB_ITEM.waitingSince) } }));
    renderWithQueryClient(<AdminTriageQueueCard />);
    const row = screen.getAllByRole('listitem')[0]!;
    expect(within(row).getByText('운영 중단 미결')).not.toHaveClass('text-coral-deep');
    expect(row).toHaveTextContent('쉬는 동아리');
    expect(row).toHaveTextContent('지원서 3건 · 가입 신청 1건');
    expect(row).toHaveTextContent('3일');
    expect(row).toHaveTextContent('미결 정리');
    expect(within(row).getByRole('link')).toHaveAttribute('href', '/admin/clubs?status=INACTIVE_PENDING');
  });

  it('운영 중단 미결을 행으로 못 넣었으면(100곳 초과·목록 실패) 건수만 아는 "운영 중단 미결 N곳" 한 줄을 둔다', () => {
    mockCounts.mockReturnValue({ data: { ...PENDING_COUNTS, clubApproval: 0, inactiveClubPending: 2 }, isError: false });
    mockQueue.mockReturnValue(triageQueue({ items: [REPORT_ITEM] }));
    renderWithQueryClient(<AdminTriageQueueCard />);
    const fallbackRow = screen.getAllByRole('listitem').at(-1)!;
    expect(within(fallbackRow).getByText('운영 중단 미결')).toBeInTheDocument();
    expect(within(fallbackRow).getByText('2곳')).toBeInTheDocument();
    expect(within(fallbackRow).getByRole('link')).toHaveAttribute('href', '/admin/clubs?status=INACTIVE_PENDING');
  });

  it('대기열 행이 없어도 운영 중단 미결 줄이 있으면 빈 안내를 띄우지 않는다', () => {
    mockCounts.mockReturnValue({ data: { ...PENDING_COUNTS, clubApproval: 0, inactiveClubPending: 1 }, isError: false });
    mockQueue.mockReturnValue(triageQueue());
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.getByText('1곳')).toBeInTheDocument();
    expect(screen.queryByText('처리할 대기 건이 없어요')).toBeNull();
  });

  it('집계에 운영 중단 미결 필드가 없으면(옛 백엔드) 그 줄을 두지 않는다', () => {
    mockCounts.mockReturnValue({ data: { ...PENDING_COUNTS, clubApproval: 0 }, isError: false });
    mockQueue.mockReturnValue(triageQueue());
    renderWithQueryClient(<AdminTriageQueueCard />);
    expect(screen.queryByText('운영 중단 미결')).toBeNull();
    expect(screen.getByText('처리할 대기 건이 없어요')).toBeInTheDocument();
  });

  describe('페이지', () => {
    it('10건까지는 페이지 버튼이 없다', () => {
      mockCounts.mockReturnValue({ data: NO_CLUB_APPROVAL, isError: false });
      mockQueue.mockReturnValue(triageQueue({ items: reportRows(10) }));
      renderWithQueryClient(<AdminTriageQueueCard />);
      expect(screen.getAllByRole('listitem')).toHaveLength(10);
      expect(screen.queryByRole('navigation', { name: '처리 대기열 페이지' })).toBeNull();
    });

    it('10건을 넘으면 10건씩 나눠 보여 주고, 건수만 아는 줄(동아리 승인·운영 중단 미결)은 마지막 페이지에만 둔다', () => {
      mockCounts.mockReturnValue({ data: PENDING_COUNTS_WITH_INACTIVE_CLUB, isError: false });
      mockQueue.mockReturnValue(triageQueue({ items: reportRows(12) }));
      renderWithQueryClient(<AdminTriageQueueCard />);
      expect(rowLinks()).toEqual(Array.from({ length: 10 }, (_, index) => `/admin/reports/${index + 1}`));
      expect(screen.queryByText('승인 대기 3건')).toBeNull();
      expect(screen.queryByText('운영 중단 미결')).toBeNull();

      const pager = screen.getByRole('navigation', { name: '처리 대기열 페이지' });
      fireEvent.click(within(pager).getByRole('button', { name: '2' }));
      expect(rowLinks()).toEqual(['/admin/reports/11', '/admin/reports/12', '/admin/clubs', '/admin/clubs?status=INACTIVE_PENDING']);
      expect(screen.getByText('승인 대기 3건')).toBeInTheDocument();
      expect(screen.getByText('운영 중단 미결')).toBeInTheDocument();
      expect(within(pager).getByRole('button', { name: '2' })).toHaveAttribute('aria-current', 'page');
      // 페이지를 넘기면 카드 첫머리(제목)로 초점이 온다 — 아래 페이지 버튼에 남지 않고, 스크롤 뒤 제목이 가려지지 않게.
      expect(document.activeElement).toHaveAttribute('data-pagination-anchor');
      expect(document.activeElement).toContainElement(screen.getByRole('heading', { name: '처리 대기열' }));
    });

    it('다시 받는 동안 잠깐 로딩으로 바뀌어도 끝나면 보던 페이지로 돌아온다', () => {
      mockCounts.mockReturnValue({ data: NO_CLUB_APPROVAL, isError: false });
      mockQueue.mockReturnValue(triageQueue({ items: reportRows(25) }));
      const { rerender } = renderWithQueryClient(<AdminTriageQueueCard />);
      fireEvent.click(screen.getByRole('button', { name: '3' }));

      mockQueue.mockReturnValue(triageQueue({ isLoading: true }));
      rerender(<AdminTriageQueueCard />);
      expect(screen.queryByRole('navigation', { name: '처리 대기열 페이지' })).toBeNull();

      mockQueue.mockReturnValue(triageQueue({ items: reportRows(25) }));
      rerender(<AdminTriageQueueCard />);
      expect(rowLinks()).toEqual(Array.from({ length: 5 }, (_, index) => `/admin/reports/${index + 21}`));
    });

    it('처리해서 행이 줄어 보던 페이지가 없어지면 마지막 페이지를 보여 준다', () => {
      mockCounts.mockReturnValue({ data: NO_CLUB_APPROVAL, isError: false });
      mockQueue.mockReturnValue(triageQueue({ items: reportRows(25) }));
      const { rerender } = renderWithQueryClient(<AdminTriageQueueCard />);
      fireEvent.click(screen.getByRole('button', { name: '3' }));
      expect(rowLinks()).toEqual(Array.from({ length: 5 }, (_, index) => `/admin/reports/${index + 21}`));

      mockQueue.mockReturnValue(triageQueue({ items: reportRows(15) }));
      rerender(<AdminTriageQueueCard />);
      expect(rowLinks()).toEqual(Array.from({ length: 5 }, (_, index) => `/admin/reports/${index + 11}`));
      expect(screen.getByRole('button', { name: '2' })).toHaveAttribute('aria-current', 'page');

      // 당긴 페이지는 확정된다 — 행이 다시 늘어도 누르지 않은 3페이지로 넘어가지 않는다.
      mockQueue.mockReturnValue(triageQueue({ items: reportRows(25) }));
      rerender(<AdminTriageQueueCard />);
      expect(rowLinks()).toEqual(Array.from({ length: 10 }, (_, index) => `/admin/reports/${index + 11}`));
      expect(screen.getByRole('button', { name: '2' })).toHaveAttribute('aria-current', 'page');
    });
  });
});
