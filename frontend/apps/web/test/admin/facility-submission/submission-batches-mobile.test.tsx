import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import type { SkippedSubmissionBooking, SubmissionBatchStatusFilter, SubmissionBatchSummary } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { SubmissionBatchesTab } from '@/app/admin/facility-bookings/_tabs/SubmissionBatchesTab';

/** 제출 대기·이력의 모바일(768px 미만) 모양 — 카드와 ⋯ 시트. 데스크탑은 submission-batches-tab.test.tsx. */
const mockDownloadBlobFile = vi.fn();
vi.mock('@/app/_lib/downloadFile', () => ({
  downloadBlobFile: (...args: unknown[]) => mockDownloadBlobFile(...args),
}));

const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

const makeBatch = (batchId: number, clubName: string, overrides: Partial<SubmissionBatchSummary> = {}): SubmissionBatchSummary => ({
  batchId, submissionNo: `SUB-20261224-00${batchId}`, facilityId: null, facilityName: null,
  facilityNames: ['커뮤니티룸(1)'], bookingCount: 2, clubNames: [clubName], submittedAt: '2026-12-24T01:00:00Z',
  submittedByName: '박도현', memo: `12월 4주차 · ${clubName}`, cancelled: false, cancelledAt: null, completed: false,
  completedAt: null, ...overrides,
});

let batches: SubmissionBatchSummary[] = [];
let listRequests: URLSearchParams[] = [];
let actions: string[] = [];
let skippedBookings: SkippedSubmissionBooking[] = [];
let isDesktop = false;
/** 요청을 붙잡아 두는 문 — 열기 전까지 응답이 오지 않는다. */
let openGate: () => void = () => undefined;
let gate: Promise<void> | null = null;
const holdRequests = () => {
  gate = new Promise((resolve) => {
    openGate = resolve;
  });
};
const widthListeners = new Set<() => void>();

const isArchived = (batch: SubmissionBatchSummary) => batch.cancelled || batch.completed;
const updateBatch = (batchId: number, changes: Partial<SubmissionBatchSummary>) => {
  batches = batches.map((batch) => (batch.batchId === batchId ? { ...batch, ...changes } : batch));
};
const server = setupServer(
  http.get('*/admin/facility-bookings/submission', ({ request }) => {
    const params = new URL(request.url).searchParams;
    listRequests.push(params);
    const content = batches.filter((batch) => isArchived(batch) === (params.get('status') === 'ARCHIVED'));
    return json({ content, page: 0, size: 10, totalElements: content.length, totalPages: content.length === 0 ? 0 : 1, hasNext: false });
  }),
  http.get('*/admin/facility-bookings/submission/:batchId/csv', async ({ params }) => {
    actions.push(`csv ${params.batchId}`);
    await gate;
    return new HttpResponse('예약번호\n1', { headers: { 'Content-Type': 'text/csv' } });
  }),
  http.delete('*/admin/facility-bookings/submission/:batchId', async ({ params }) => {
    actions.push(`cancel ${params.batchId}`);
    await gate;
    updateBatch(Number(params.batchId), { cancelled: true, cancelledAt: '2026-12-28T03:00:00Z' });
    return new HttpResponse(null, { status: 204 });
  }),
  http.post('*/admin/facility-bookings/submission/:batchId/complete', ({ params }) => {
    actions.push(`complete ${params.batchId}`);
    const completedAt = '2026-12-28T03:00:00Z';
    updateBatch(Number(params.batchId), { completed: true, completedAt });
    return json({
      totalCount: 2, confirmedCount: 2 - skippedBookings.length, skippedCount: skippedBookings.length, completedAt, skippedBookings,
    });
  }),
);
const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 창은 열린 직후의 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00+09:00') });
  batches = [makeBatch(1, '들꽃'), makeBatch(2, '새벽별', { submittedAt: '2026-12-28T01:00:00Z' })];
  listRequests = [];
  actions = [];
  skippedBookings = [];
  gate = null;
  isDesktop = false;
  mockDownloadBlobFile.mockReset();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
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

const renderTab = (statusFilter: SubmissionBatchStatusFilter = 'REVIEWING') => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <SubmissionBatchesTab statusFilter={statusFilter} />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
};
const card = async (submissionNo: string) => {
  const manageButton = await screen.findByRole('button', { name: `${submissionNo} 관리` });
  return within(manageButton.closest('li') ?? document.body);
};
const openSheet = async (submissionNo: string) => {
  fireEvent.click((await card(submissionNo)).getByRole('button', { name: `${submissionNo} 관리` }));
  const sheet = within(await screen.findByRole('dialog', { name: submissionNo }));
  passDoubleTapWindow();
  return sheet;
};
const listBox = (name = '제출 대기 목록') => screen.getByRole('group', { name });

describe('제출 대기·이력 — 모바일', () => {
  it('진행 중 카드는 표에 있던 값과 다음 할 일 두 개를 보이고, 3일부터 경과일을 강조한다', async () => {
    renderTab();

    const first = (await card('SUB-20261224-001')).getByText('12월 4주차 · 들꽃').closest('li');
    expect(first).toHaveTextContent('제출 대기');
    expect(first).toHaveTextContent('SUB-20261224-001 · 박도현');
    expect(first).toHaveTextContent('들꽃 · 커뮤니티룸(1) · 2건');
    expect(first).toHaveTextContent('생성일 2026.12.24 · 생성 4일 경과');
    expect(within(first ?? document.body).getByText('생성 4일 경과')).toHaveClass('text-warm-deep');
    expect((await card('SUB-20261224-001')).getByRole('link', { name: 'SUB-20261224-001 제출 정보 보기' })).toHaveAttribute(
      'href',
      '/admin/facility-bookings/submission/1/transcribe',
    );
    expect((await card('SUB-20261224-002')).queryByText(/경과/)).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('끝난 목록은 처리일과 상세 버튼 하나를 보이고, 시트에 취소가 없다', async () => {
    batches = [
      makeBatch(3, '들꽃', { completed: true, completedAt: '2026-12-26T01:00:00Z' }),
      makeBatch(4, '새벽별', { cancelled: true, cancelledAt: '2026-12-27T01:00:00Z', memo: null, clubNames: [] }),
    ];
    renderTab('ARCHIVED');

    const completed = await card('SUB-20261224-003');
    expect(completed.getByText('생성일 2026.12.24 · 완료 2026.12.26')).toBeInTheDocument();
    expect(completed.getByRole('link', { name: 'SUB-20261224-003 상세' })).toHaveAttribute('href', '/admin/facility-bookings/submission/3');
    expect(completed.queryByRole('button', { name: /완료 처리/ })).not.toBeInTheDocument();
    // 메모가 없으면 제출번호가 제목이라 아랫줄에는 만든 사람만 남는다.
    const cancelled = await card('SUB-20261224-004');
    expect(cancelled.getByText('박도현')).toBeInTheDocument();
    expect(cancelled.getByText('커뮤니티룸(1) · 2건')).toBeInTheDocument();
    expect(cancelled.getByText('생성일 2026.12.24 · 취소 2026.12.27')).toBeInTheDocument();

    const sheet = await openSheet('SUB-20261224-003');
    expect(sheet.getByRole('link', { name: /^상세/ })).toHaveAttribute('href', '/admin/facility-bookings/submission/3');
    expect(sheet.getByRole('button', { name: /^CSV 받기/ })).toBeInTheDocument();
    expect(sheet.queryByRole('button', { name: /취소/ })).not.toBeInTheDocument();
  });

  it('CSV 를 받는 동안 시트를 두고 항목을 잠그며, 다 받으면 닫고 ⋯ 로 초점을 돌려준다', async () => {
    holdRequests();
    renderTab();
    (await screen.findByRole('button', { name: 'SUB-20261224-001 관리' })).focus();
    const sheet = await openSheet('SUB-20261224-001');
    fireEvent.click(sheet.getByRole('button', { name: /^CSV 받기/ }));

    await waitFor(() => expect(sheet.getByRole('button', { name: 'CSV 받기 받는 중입니다' })).toHaveAttribute('aria-disabled', 'true'));
    fireEvent.click(sheet.getByRole('button', { name: /^CSV 받기/ }));
    fireEvent.click(sheet.getByRole('button', { name: /^제출 목록 취소/ }));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: 'SUB-20261224-001' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog', { name: '제출 목록을 취소할까요?' })).not.toBeInTheDocument();
    await waitFor(() => expect(actions).toEqual(['csv 1']));

    openGate();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(mockDownloadBlobFile).toHaveBeenCalledWith('facility-submission-SUB-20261224-001.csv', expect.any(Blob));
    expect(actions).toEqual(['csv 1']);
    await waitFor(() => expect(screen.getByRole('button', { name: 'SUB-20261224-001 관리' })).toHaveFocus());
  });

  it('CSV 를 받지 못하면 시트를 두고 다시 누를 수 있게 한다', async () => {
    server.use(
      http.get('*/admin/facility-bookings/submission/:batchId/csv', () =>
        HttpResponse.json({ ok: false, message: '서버 오류가 발생했습니다.', data: null }, { status: 500 }),
      ),
    );
    renderTab();
    const sheet = await openSheet('SUB-20261224-001');
    fireEvent.click(sheet.getByRole('button', { name: /^CSV 받기/ }));

    expect(await screen.findByText('CSV 다운로드에 실패했어요. 잠시 후 다시 시도해 주세요.')).toBeInTheDocument();
    expect(sheet.getByRole('button', { name: /^CSV 받기/ })).not.toHaveAttribute('aria-disabled');
  });

  it('시트에서 취소하면 보내는 동안 닫히지 않고, 끝나면 둘 다 닫고 목록 상자로 초점을 옮긴다', async () => {
    holdRequests();
    renderTab();
    const sheet = await openSheet('SUB-20261224-001');
    fireEvent.click(sheet.getByRole('button', { name: /^제출 목록 취소/ }));
    const dialog = within(await screen.findByRole('dialog', { name: '제출 목록을 취소할까요?' }));
    // 항목을 두 번 두드린 둘째 누름이 확인 버튼에 떨어져도 취소하지 않는다.
    fireEvent.click(dialog.getByRole('button', { name: '제출 목록 취소' }));
    expect(dialog.getByRole('button', { name: '제출 목록 취소' })).toBeEnabled();

    passDoubleTapWindow();
    fireEvent.click(dialog.getByRole('button', { name: '제출 목록 취소' }));
    await waitFor(() => expect(actions).toEqual(['cancel 1']));
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(screen.getByRole('dialog', { name: '제출 목록을 취소할까요?' })).toBeInTheDocument();
    expect(screen.getByText('담긴 예약이 미제출 예약으로 돌아갑니다')).toBeInTheDocument();

    openGate();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(() => expect(listBox()).toHaveFocus());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'SUB-20261224-001 관리' })).not.toBeInTheDocument());
    expect(listBox()).toHaveFocus();
  });

  it('카드에서 완료 처리하고 제외된 예약이 있으면 결과 창을 닫은 뒤 목록 상자로 초점을 옮긴다', async () => {
    batches = [makeBatch(1, '들꽃')];
    skippedBookings = [{ bookingId: 31, status: 'CANCELLED', reason: '취소됨' }];
    renderTab();
    await card('SUB-20261224-001');
    const onListFocus = vi.fn();
    listBox().addEventListener('focus', onListFocus);
    fireEvent.click((await card('SUB-20261224-001')).getByRole('button', { name: 'SUB-20261224-001 완료 처리' }));
    const confirm = within(await screen.findByRole('dialog', { name: '학교 제출을 완료하시겠습니까?' }));
    passDoubleTapWindow();
    fireEvent.click(confirm.getByRole('button', { name: '완료 처리' }));

    const result = within(await screen.findByRole('dialog', { name: '학교 제출 완료' }));
    expect(result.getByText('예약 #31 · 취소됨')).toBeInTheDocument();
    // 확인 창이 닫힐 때 결과 창 뒤에 가려진 목록으로 초점이 새지 않는다.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
    expect(onListFocus).not.toHaveBeenCalled();
    passDoubleTapWindow();
    fireEvent.click(result.getByRole('button', { name: '확인' }));
    // 마지막 목록이라 안이 비어도 묶음은 남아 초점을 받는다.
    expect(await screen.findByText('진행 중인 제출 목록이 없어요')).toBeInTheDocument();
    await waitFor(() => expect(listBox()).toHaveFocus());
    expect(actions).toEqual(['complete 1']);
  });

  it('생성일은 접혀 있고 걸린 수를 세며, 초기화하면 함께 풀린다', async () => {
    renderTab();
    await card('SUB-20261224-001');
    const filterButton = screen.getByRole('button', { name: '생성일' });
    const panel = document.getElementById(filterButton.getAttribute('aria-controls') ?? '');
    expect(panel).toHaveClass('max-md:hidden');
    expect(panel).not.toContainElement(screen.getByLabelText('제출 목록 검색'));

    fireEvent.click(filterButton);
    expect(panel).not.toHaveClass('max-md:hidden');
    fireEvent.change(screen.getByLabelText('생성일 시작'), { target: { value: '2026-12-20' } });
    expect(filterButton).toHaveAccessibleName('생성일 1개 적용됨');
    await waitFor(() => expect(listRequests.at(-1)?.get('submittedFrom')).toBe('2026-12-20'));

    fireEvent.click(screen.getByRole('button', { name: '필터 초기화' }));
    expect(filterButton).toHaveAccessibleName('생성일');
  });

  it('화면이 넓어지면 시트를 닫고 표로 바꾸며, 다시 좁혀도 저절로 열리지 않는다', async () => {
    renderTab();
    await openSheet('SUB-20261224-001');
    const resizeTo = (desktop: boolean) => {
      isDesktop = desktop;
      act(() => widthListeners.forEach((notify) => notify()));
    };

    resizeTo(true);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByRole('table')).toBeInTheDocument();
    resizeTo(false);
    expect(await screen.findByRole('button', { name: 'SUB-20261224-001 관리' })).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
