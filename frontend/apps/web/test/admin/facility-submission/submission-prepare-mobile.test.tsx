import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import type { SubmissionCandidateBooking } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { SubmissionPrepareTab } from '@/app/admin/facility-bookings/_tabs/SubmissionPrepareTab';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));

/** 제출 준비의 모바일(768px 미만) 모양 — 접힌 필터·동아리 카드·아래 고정 바. 데스크탑은 submission-prepare-tab.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown, status = 200) => HttpResponse.json({ ok: true, message: null, data }, { status });

const makeBooking = (
  bookingId: number,
  clubName: string,
  overrides: Partial<SubmissionCandidateBooking> = {},
): SubmissionCandidateBooking => ({
  bookingId, facilityId: 3, facilityName: '커뮤니티룸(1)', clubId: clubName === '들꽃' ? 10 : 11, clubName,
  applicantName: '박도현', contactPhone: '010-0000-0000', reservationDate: '2027-01-05', startTime: '18:00:00',
  endTime: '20:00:00', purpose: '정기 모임', attendeeCount: 15, status: 'APPROVED', submitted: false, selectable: true,
  submissionNo: null, submissionBatchId: null, decidedByName: '이서연', decidedAt: '2026-12-27T01:00:00Z', ...overrides,
});
const submittedBooking = makeBooking(4, '새벽별', {
  submitted: true, selectable: false, submissionNo: 'SUB-20261226-001', submissionBatchId: 7,
});

let bookings: SubmissionCandidateBooking[] = [];
let candidateRequests: URLSearchParams[] = [];
let createdBodies: unknown[] = [];
let isDesktop = false;

const server = setupServer(
  http.get('*/admin/facility-bookings/submission/candidates', ({ request }) => {
    candidateRequests.push(new URL(request.url).searchParams);
    return json({
      summary: {
        approvedCount: bookings.filter((booking) => booking.status === 'APPROVED').length,
        awaitingCount: bookings.filter((booking) => booking.selectable).length,
        submittedCount: bookings.filter((booking) => booking.submitted).length,
        confirmedCount: bookings.filter((booking) => booking.status === 'CONFIRMED').length,
      },
      bookings,
    });
  }),
  http.post('*/admin/facility-bookings/submission', async ({ request }) => {
    createdBodies.push(await request.json());
    const batchId = createdBodies.length;
    const submissionNo = `SUB-20261228-00${batchId}`;
    return json({ batchId, submissionNo, csvFileName: `${submissionNo}.csv` }, 201);
  }),
);

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 창은 열린 직후의 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00+09:00') });
  bookings = [
    makeBooking(1, '들꽃'),
    makeBooking(2, '들꽃', { reservationDate: '2027-01-12' }),
    makeBooking(3, '새벽별', { startTime: '14:00:00', endTime: '16:00:00' }),
    submittedBooking,
  ];
  candidateRequests = [];
  createdBodies = [];
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
});
afterEach(() => {
  server.resetHandlers();
  // 열린 직후의 누름을 삼키는 리스너는 때가 지난 뒤 첫 누름에서 떨어진다 — 남기면 같은 시각에서 시작하는 다음 테스트의 누름을 삼킨다.
  passDoubleTapWindow();
  fireEvent.click(document.body);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const renderTab = async () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <SubmissionPrepareTab />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  await screen.findByRole('group', { name: '들꽃' });
};
const bottomBar = () => within(screen.getByRole('region', { name: '제출 목록 만들기' }));
const clubCard = (clubName: string) => within(screen.getByRole('group', { name: clubName }));
const filterButton = () => screen.getByRole('button', { name: /^기간·상태/ });
const filterPanel = () => document.getElementById(filterButton().getAttribute('aria-controls') ?? '');

describe('제출 준비 — 모바일', () => {
  it('고른 숫자 칸의 보조 문구만 보이게 적고, 버튼 이름에는 네 칸 모두 남긴다', async () => {
    await renderTab();

    expect(screen.getByRole('button', { name: /^미제출 예약 3 승인 완료 중 아직 목록에 없는 예약$/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByRole('button', { name: /^학교 등록 완료 0 학교 시스템 반영 확인\(확정\)$/ })).toBeInTheDocument();
    const visibleNotes = screen.getAllByText('승인 완료 중 아직 목록에 없는 예약').filter((note) => note.closest('button') === null);
    expect(visibleNotes).toHaveLength(1);
  });

  it('예약 한 줄은 날짜·시간과 목적·인원·승인일을 적고, 줄은 상세를 열고 체크는 선택만 바꾼다', async () => {
    await renderTab();

    const row = clubCard('들꽃').getByRole('button', {
      name: '01-05(화) 18:00~20:00 승인 완료 정기 모임 · 15명 · 승인 2026.12.27',
    });
    fireEvent.click(clubCard('들꽃').getByRole('checkbox', { name: '들꽃 2027-01-05 18:00 선택' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(bottomBar().getByText('2건 선택 · 동아리 2곳')).toBeInTheDocument();

    fireEvent.click(row);
    expect(await screen.findByRole('dialog', { name: '들꽃 예약 상세' })).toBeInTheDocument();
    expect(screen.getByText('2건 선택 · 동아리 2곳')).toBeInTheDocument();
  });

  it('제출번호 링크는 상세를 여는 버튼 밖에 있다', async () => {
    await renderTab();
    fireEvent.change(screen.getByLabelText('제출 상태'), { target: { value: 'SUBMITTED' } });

    const link = clubCard('새벽별').getByRole('link', { name: 'SUB-20261226-001' });
    expect(link).toHaveAttribute('href', '/admin/facility-bookings/submission/7');
    expect(link.closest('button')).toBeNull();
    expect(clubCard('새벽별').getByRole('checkbox', { name: '새벽별 2027-01-05 18:00 선택' })).toBeDisabled();
  });

  it('인원이나 승인일이 없으면 빈 표시 대신 그 칸을 뺀다', async () => {
    bookings = [makeBooking(1, '들꽃', { status: 'PENDING', selectable: false, attendeeCount: null, decidedByName: null, decidedAt: null }), makeBooking(2, '들꽃')];
    await renderTab();
    fireEvent.change(screen.getByLabelText('제출 상태'), { target: { value: 'ALL' } });

    expect(clubCard('들꽃').getByRole('button', { name: '01-05(화) 18:00~20:00 승인 대기 정기 모임' })).toBeInTheDocument();
  });

  it('동아리 체크와 전체 해제·전체 선택이 아래 바의 수를 바꾸고, 0건이면 만들기를 끈다', async () => {
    await renderTab();
    const createButton = () => bottomBar().getByRole('button', { name: '제출 목록 만들기' });
    // 위 툴바의 같은 버튼은 모바일에서 그리지 않는다.
    expect(screen.getAllByRole('button', { name: /제출 목록 만들기/ })).toHaveLength(1);
    expect(bottomBar().getByText('3건 선택 · 동아리 2곳')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('checkbox', { name: '들꽃 전체 선택' }));
    expect(bottomBar().getByText('1건 선택 · 동아리 1곳')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '전체 해제' }));
    expect(bottomBar().getByText('0건 선택')).toBeInTheDocument();
    expect(createButton()).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '전체 선택' }));
    expect(bottomBar().getByText('3건 선택 · 동아리 2곳')).toBeInTheDocument();
    expect(createButton()).toBeEnabled();
  });

  it('시간표로 바꿔도 아래 바에서 고른 예약만 동아리별 묶음으로 보낸다', async () => {
    await renderTab();
    fireEvent.click(screen.getByRole('checkbox', { name: '들꽃 2027-01-12 18:00 선택' }));
    fireEvent.click(screen.getByRole('tab', { name: '시간표' }));
    expect(screen.getByRole('table')).toBeInTheDocument();

    fireEvent.click(bottomBar().getByRole('button', { name: '제출 목록 만들기' }));
    const dialog = within(await screen.findByRole('dialog', { name: '제출 목록 2개를 만들까요?' }));
    // 바의 버튼을 두 번 두드린 둘째 누름이 창의 버튼에 떨어져도 만들지 않는다.
    fireEvent.click(dialog.getByRole('button', { name: '목록 만들기' }));
    expect(dialog.getByRole('button', { name: '목록 만들기' })).toBeEnabled();

    passDoubleTapWindow();
    fireEvent.click(dialog.getByRole('button', { name: '목록 만들기' }));
    expect(await screen.findByRole('dialog', { name: '제출 목록 2개가 만들어졌어요' })).toBeInTheDocument();
    expect(createdBodies).toEqual([
      { bookingIds: [1], memo: '12월 4주차 · 들꽃' },
      { bookingIds: [3], memo: '12월 4주차 · 새벽별' },
    ]);
  });

  it('기간·상태는 접혀 있고, 기본값과 다른 조건만 센다', async () => {
    await renderTab();
    expect(filterButton()).toHaveAttribute('aria-expanded', 'false');
    expect(filterButton()).toHaveAccessibleName('기간·상태');
    expect(filterPanel()).toHaveClass('max-md:hidden');
    // 검색은 접히지 않는다.
    expect(filterPanel()).not.toContainElement(screen.getByLabelText('동아리 검색'));

    fireEvent.click(filterButton());
    expect(filterPanel()).not.toHaveClass('max-md:hidden');
    const panel = within(filterPanel() ?? document.body);
    fireEvent.click(panel.getByRole('button', { name: '다음 달' }));
    expect(filterButton()).toHaveAccessibleName('기간·상태 1개 적용됨');
    await waitFor(() => expect(candidateRequests.at(-1)?.get('startDate')).toBe('2027-01-01'));

    await screen.findByRole('group', { name: '들꽃' });
    fireEvent.change(panel.getByLabelText('제출 상태'), { target: { value: 'ALL' } });
    expect(filterButton()).toHaveAccessibleName('기간·상태 2개 적용됨');
    fireEvent.change(panel.getByLabelText('제출 상태'), { target: { value: 'NEED' } });
    fireEvent.change(panel.getByLabelText('시작일'), { target: { value: '2026-12-28' } });
    expect(filterButton()).toHaveAccessibleName('기간·상태');
  });

  it('잘못된 기간 안내는 접힌 칸 밖에 있다', async () => {
    await renderTab();
    fireEvent.change(screen.getByLabelText('종료일'), { target: { value: '2026-12-01' } });

    expect(filterPanel()).not.toContainElement(screen.getByRole('alert'));
    expect(screen.getByRole('alert')).toHaveTextContent('조회 기간을 확인해주세요');
  });

  it('768px 이상은 아래 바 없이 위 툴바에 만들기 버튼을 둔다', async () => {
    isDesktop = true;
    await renderTab();
    await act(async () => undefined);

    expect(screen.queryByRole('region', { name: '제출 목록 만들기' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '제출 목록 만들기 (2개 동아리)' })).toBeInTheDocument();
    expect(clubCard('들꽃').getAllByRole('button', { name: '상세' })).toHaveLength(2);
  });
});
