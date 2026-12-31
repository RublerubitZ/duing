import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { delay, http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import type { AdminFacilityBookingDetail, AdminFacilityBookingSummary, BookingStatus } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { ToastProvider } from '@/app/_components/toast/ToastProvider';
import { BookingManagementTab } from '@/app/admin/facility-bookings/_tabs/BookingManagementTab';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

/** 시설 예약 검토의 모바일(768px 미만) 모양 — 카드 목록·접힌 필터·바닥 시트·고정 버튼. 데스크탑은 같은 폴더의 다른 파일. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

const makeBooking = (
  bookingId: number,
  clubName: string,
  overrides: Partial<AdminFacilityBookingDetail & AdminFacilityBookingSummary> = {},
): AdminFacilityBookingDetail & AdminFacilityBookingSummary => ({
  bookingId, clubId: bookingId, clubName, facilityId: 3, roomName: '커뮤니티룸(1)',
  date: '2026-07-30', startTime: '14:00', endTime: '16:00', status: 'PENDING', purpose: '정기 모임', attendeeCount: 15,
  createdAt: '2026-12-26T01:00:00Z', conflictSuspected: false, partiallyMatched: false, contactPhone: '010-0000-0000',
  crawlBasisAt: '2026-12-28T02:57:00Z', stale: false, overlaps: [], overlappingPendingCount: 0,
  history: [{ previousStatus: null, newStatus: 'PENDING', reason: null, changedAt: '2026-12-26T01:00:00Z' }],
  ...overrides,
});

let bookings = [makeBooking(17, '들꽃')];
let listRequests: URLSearchParams[] = [];
let actions: Array<{ path: string; body: unknown }> = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();

const NEXT_STATUS: Record<string, BookingStatus | undefined> = { approve: 'APPROVED', reject: 'REJECTED' };
const server = setupServer(
  http.get('*/facilities', () => json([{ id: 3, roomName: '커뮤니티룸(1)', location: null }])),
  http.get('*/admin/facility-bookings/summary', () =>
    json({
      pendingCount: 2, todaySubmittedCount: 1, oldestPendingWaitingDays: 2, approvedWaitingCount: 1,
      oldestApprovedWaitingDays: 9, conflictCount: 1, conflictSuspectedCount: 1, confirmedThisMonthCount: 0,
      crawledAt: '2026-12-28T02:57:00Z',
    }),
  ),
  http.get('*/admin/facility-bookings', ({ request }) => {
    const params = new URL(request.url).searchParams;
    listRequests.push(params);
    const status = params.get('status');
    const content = bookings.filter((booking) => status === null || booking.status === status);
    return json({ content, page: 0, size: 20, totalElements: content.length, totalPages: 1, hasNext: false });
  }),
  http.get('*/admin/facility-bookings/:bookingId', ({ params }) =>
    json(bookings.find((booking) => booking.bookingId === Number(params.bookingId))),
  ),
  http.post('*/admin/facility-bookings/:bookingId/:action', async ({ request, params }) => {
    const rawBody = await request.text();
    actions.push({ path: `${params.bookingId}/${params.action}`, body: rawBody === '' ? null : JSON.parse(rawBody) });
    const status = NEXT_STATUS[String(params.action)];
    bookings = bookings.map((booking) =>
      booking.bookingId === Number(params.bookingId) && status ? { ...booking, status } : booking,
    );
    return new HttpResponse(null, { status: 204 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 확인 창과 시트는 열린 직후의 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00+09:00') });
  bookings = [makeBooking(17, '들꽃')];
  listRequests = [];
  actions = [];
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const renderTab = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>
          <BookingManagementTab />
        </ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
};
const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const resizeTo = (desktop: boolean) => {
  isDesktop = desktop;
  act(() => widthListeners.forEach((notify) => notify()));
};
/** Radix 는 창을 연 누름을 바깥 누름으로 받지 않으려고 다음 틱에 듣기 시작한다 — 기다리지 않으면 누름이 헛돈다. */
const pressOutside = async () => {
  await act(() => new Promise((resolve) => setTimeout(resolve, 0)));
  fireEvent.pointerDown(document.body);
};
const openSheet = async (bookingId: number) => {
  fireEvent.click(await screen.findByRole('button', { name: `#${bookingId} 검토` }));
  await screen.findByText('처리 이력');
  passDoubleTapWindow();
};
const actionBar = () => screen.getByRole('group', { name: '예약 처리' });
const actionNames = () =>
  within(actionBar())
    .getAllByRole('button')
    .map((button) => button.textContent);
const openAction = (name: string) => fireEvent.click(within(actionBar()).getByRole('button', { name }));
const confirmDialog = (name: string) => within(screen.getByRole('dialog', { name }));

describe('시설 예약 검토 목록 — 모바일', () => {
  it('표 대신 카드로, 표에 있던 값을 모두 보여 준다', async () => {
    bookings = [
      makeBooking(17, '들꽃'),
      makeBooking(18, '새벽별', { conflictSuspected: true, partiallyMatched: true, approvedWaitingDays: 9 }),
    ];
    renderTab();

    const [first, second] = (await screen.findAllByRole('button', { name: /^#\d+ 검토$/ })).map((button) =>
      button.closest('li'),
    );
    expect(first).toHaveTextContent('들꽃 #17승인 대기');
    expect(first).toHaveTextContent('7월 30일 (목) 14:00~16:00');
    expect(first).toHaveTextContent('커뮤니티룸(1) · 15명 · 정기 모임');
    expect(first).toHaveTextContent('신청 2026.12.26 10:00 · 2일 경과');
    expect(second).toHaveTextContent('충돌 의심부분 반영');
    expect(second).toHaveTextContent('학교 반영 대기 D+9');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('올해가 아닌 예약은 카드·상세·데스크탑 표에 연도를 붙인다', async () => {
    bookings = [makeBooking(17, '들꽃', { date: '2025-03-14' })];
    renderTab();
    const usageTime = '2025년 3월 14일 (금) 14:00~16:00';
    expect(await screen.findByText(usageTime)).toBeInTheDocument();

    await openSheet(17);
    expect(within(screen.getByRole('dialog', { name: '예약 신청 검토' })).getByText(usageTime)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '닫기' }));

    resizeTo(true);
    expect(within(await screen.findByRole('table')).getByText(usageTime)).toBeInTheDocument();
  });

  it('숫자 칸은 고른 칸의 보조 문구만 한 줄로 보이고, 누르면 그 상태를 불러온다', async () => {
    renderTab();
    const approved = await screen.findByRole('button', { name: /^학교 반영 대기/ });
    const visibleNote = () => approved.closest('ul')?.nextElementSibling;
    expect(visibleNote()).toHaveTextContent('오늘 접수 1건 · 최장 2일 대기');

    fireEvent.click(approved);
    expect(visibleNote()).toHaveTextContent('최장 D+9');
    await waitFor(() => expect(listRequests.at(-1)?.get('status')).toBe('APPROVED'));

    fireEvent.click(screen.getByRole('tab', { name: '전체' }));
    expect(visibleNote()).toBeNull();
  });

  it('필터는 접혀 있다가 펼쳐지고, 고른 조건의 수와 정렬 이름을 줄에 남긴다', async () => {
    renderTab();
    await screen.findByRole('button', { name: '#17 검토' });
    const toggle = screen.getByRole('button', { name: '필터·정렬' });
    const panelId = toggle.getAttribute('aria-controls') ?? '';
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.getElementById(panelId)).toHaveClass('max-md:hidden');
    expect(screen.getByText('오래 기다린 순')).toBeInTheDocument();

    fireEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(document.getElementById(panelId)).not.toHaveClass('max-md:hidden');

    fireEvent.change(await screen.findByRole('combobox', { name: '시설 필터' }), { target: { value: '3' } });
    fireEvent.change(screen.getByRole('combobox', { name: '정렬' }), { target: { value: 'USAGE_ASC' } });
    expect(screen.getByRole('button', { name: '필터·정렬 2개 적용됨' })).toBeInTheDocument();
    expect(screen.queryByText('오래 기다린 순')).not.toBeInTheDocument();
    await waitFor(() => expect(listRequests.at(-1)?.get('sort')).toBe('USAGE_ASC'));
    expect(listRequests.at(-1)?.get('facilityId')).toBe('3');

    resizeTo(true);
    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '시설 필터' })).toHaveValue('3');
  });

  it('승인 대기가 아니면 기본 정렬을 오래 기다린 순이라고 적지 않는다', async () => {
    renderTab();
    fireEvent.click(await screen.findByRole('tab', { name: '전체' }));
    expect(screen.queryByText('오래 기다린 순')).not.toBeInTheDocument();
  });
});

describe('예약 상세 — 모바일', () => {
  it.each<[BookingStatus, string[] | null]>([
    ['PENDING', ['거절', '승인']],
    ['APPROVED', ['충돌 전환', '취소', '수동 확정']],
    ['CONFLICT', ['취소', '재승인']],
    ['CONFIRMED', ['취소']],
    ['REJECTED', null],
    ['CANCELLED', null],
  ])('%s 는 위험한 처리를 왼쪽, 진행을 오른쪽에 둔다', async (status, names) => {
    bookings = [makeBooking(17, '들꽃', { status })];
    renderTab();
    fireEvent.click(await screen.findByRole('tab', { name: '전체' }));
    await openSheet(17);

    if (names === null) expect(screen.queryByRole('group', { name: '예약 처리' })).not.toBeInTheDocument();
    else expect(actionNames()).toEqual(names);
  });

  it('시간표에 그려진 색의 뜻과 겹친 예약의 시간·단체·종류를 적는다', async () => {
    bookings = [
      makeBooking(17, '들꽃', {
        overlaps: [
          { source: 'SCHOOL', organization: '학생지원팀', startTime: '13:00:00', endTime: '15:00:00' },
          { source: 'INTERNAL', organization: '', startTime: '17:00', endTime: '18:00' },
          { source: 'OWN', organization: '들꽃', startTime: '15:00', endTime: '16:00' },
        ],
      }),
    ];
    renderTab();
    await openSheet(17);

    const textsOf = (name: string) =>
      within(screen.getByRole('list', { name }))
        .getAllByRole('listitem')
        .map((item) => item.textContent);
    // 신청 시간이 모두 겹쳐 '신청' 색은 그려지지 않는다. 신청 시간 밖의 칸은 단체 이름이 아니라 '점유'다.
    const legend = screen.getByRole('group', { name: '검증 컨텍스트 타임라인' }).querySelector('ul[aria-hidden]');
    expect([...(legend?.children ?? [])].map((item) => item.textContent)).toEqual(['충돌', '반영', '점유']);
    expect(textsOf('겹친 예약')).toEqual([
      '13:00~15:00 · 학생지원팀 · 학교 일정',
      '17:00~18:00 · 내부 승인 예약',
      '15:00~16:00 · 들꽃 · 이 동아리의 학교 반영',
    ]);
  });

  it('닫기는 불러오는 중에도 있고, 카드를 두 번 두드린 누름으로는 닫히지 않는다', async () => {
    server.use(http.get('*/admin/facility-bookings/17', async () => delay('infinite')));
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: '#17 검토' }));

    const close = screen.getByRole('button', { name: '닫기' });
    fireEvent.click(close);
    await pressOutside();
    expect(screen.getByRole('dialog', { name: '예약 신청 검토' })).toBeInTheDocument();

    passDoubleTapWindow();
    fireEvent.click(close);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('막 열린 동안에는 이전·다음도 흘려보내고, 그 뒤에는 이웃 신청으로 옮긴다', async () => {
    bookings = [makeBooking(17, '들꽃'), makeBooking(18, '새벽별'), makeBooking(19, '소리마당')];
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: '#18 검토' }));
    await screen.findByText('처리 이력');

    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    fireEvent.click(screen.getByRole('button', { name: '이전' }));
    expect(within(screen.getByRole('dialog')).getByText('#18')).toBeInTheDocument();

    passDoubleTapWindow();
    fireEvent.click(screen.getByRole('button', { name: '다음' }));
    expect(await within(screen.getByRole('dialog')).findByText('#19')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '다음' })).toBeDisabled();

    // 옮긴 신청도 막 열린 창이다 — 연달아 누르면 한 건을 건너뛴다.
    fireEvent.click(screen.getByRole('button', { name: '이전' }));
    expect(within(screen.getByRole('dialog')).getByText('#19')).toBeInTheDocument();
    passDoubleTapWindow();
    fireEvent.click(screen.getByRole('button', { name: '이전' }));
    expect(await within(screen.getByRole('dialog')).findByText('#18')).toBeInTheDocument();
  });

  it('막 열린 동안에는 아래 처리 버튼도 흘려보낸다', async () => {
    renderTab();
    fireEvent.click(await screen.findByRole('button', { name: '#17 검토' }));
    await screen.findByText('처리 이력');

    openAction('승인');
    expect(screen.queryByRole('dialog', { name: '승인' })).not.toBeInTheDocument();
    passDoubleTapWindow();
    openAction('승인');
    expect(screen.getByRole('dialog', { name: '승인' })).toBeInTheDocument();
  });

  it('보내는 동안에는 시트의 닫기·이전·다음·처리 버튼이 모두 잠긴다', async () => {
    bookings = [makeBooking(17, '들꽃'), makeBooking(18, '새벽별'), makeBooking(19, '소리마당')];
    server.use(http.post('*/admin/facility-bookings/18/approve', async () => delay('infinite')));
    renderTab();
    await openSheet(18);
    const sheet = within(screen.getByRole('dialog', { name: '예약 신청 검토' }));
    openAction('승인');
    passDoubleTapWindow();
    fireEvent.click(confirmDialog('승인').getByRole('button', { name: '승인' }));

    await waitFor(() => expect(sheet.getByRole('button', { name: '닫기', hidden: true })).toBeDisabled());
    ['이전', '다음', '거절', '승인'].forEach((name) =>
      expect(sheet.getByRole('button', { name, hidden: true })).toBeDisabled(),
    );
  });

  it('바깥을 누르면 열린 창이 위에서부터 하나씩 닫힌다', async () => {
    renderTab();
    await openSheet(17);
    openAction('승인');
    passDoubleTapWindow();

    await pressOutside();
    await waitFor(() => expect(screen.queryByRole('dialog', { name: '승인' })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: '예약 신청 검토' })).toBeInTheDocument();

    await pressOutside();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('승인을 두 번 두드려도 요청이 나가거나 창이 닫히지 않고, 그 뒤에는 한 번만 나간다', async () => {
    renderTab();
    await openSheet(17);
    openAction('승인');

    const dialog = confirmDialog('승인');
    fireEvent.click(dialog.getByRole('button', { name: '승인' }));
    fireEvent.click(dialog.getByRole('button', { name: '돌아가기' }));
    await pressOutside();
    expect(screen.getByRole('dialog', { name: '승인' })).toBeInTheDocument();
    expect(actions).toEqual([]);

    passDoubleTapWindow();
    fireEvent.click(dialog.getByRole('button', { name: '승인' }));
    await waitFor(() => expect(actionNames()).toEqual(['충돌 전환', '취소', '수동 확정']));
    expect(actions).toEqual([{ path: '17/approve', body: null }]);
  });

  it('폭이 바뀌어도 시트와 거절 사유가 남고, 적은 사유가 그대로 나간다', async () => {
    renderTab();
    await openSheet(17);
    openAction('거절');
    fireEvent.change(screen.getByRole('textbox', { name: '거절 사유' }), { target: { value: '다른 행사와 겹칩니다.' } });

    resizeTo(true);
    resizeTo(false);
    expect(screen.getByRole('textbox', { name: '거절 사유' })).toHaveValue('다른 행사와 겹칩니다.');

    passDoubleTapWindow();
    fireEvent.click(confirmDialog('거절').getByRole('button', { name: '거절' }));
    await waitFor(() => expect(screen.queryByRole('group', { name: '예약 처리' })).not.toBeInTheDocument());
    expect(actions).toEqual([{ path: '17/reject', body: { reason: '다른 행사와 겹칩니다.' } }]);
    expect(screen.getByRole('dialog', { name: '예약 신청 검토' })).toBeInTheDocument();
  });

  it('승인이 충돌로 막히면 안내를 화면 안으로 끌어오고, 채워진 사유로 거절할 때도 두 번 두드리기를 흘려보낸다', async () => {
    const scrolled: string[] = [];
    // jsdom 에는 scrollIntoView 가 없다 — 이 테스트에서만 두고 끝나면 지운다.
    Element.prototype.scrollIntoView = function scrollIntoView() {
      scrolled.push(this.textContent ?? '');
    };
    onTestFinished(() => {
      Reflect.deleteProperty(Element.prototype, 'scrollIntoView');
    });
    server.use(
      http.post('*/admin/facility-bookings/17/approve', () =>
        HttpResponse.json(
          {
            ok: false, message: '겹칩니다', code: 'FACILITY_BOOKING_SCHOOL_CONFLICT',
            data: {
              conflicts: [{ source: 'SCHOOL', organization: '교무처', start: '14:00', end: '15:00' }],
              crawlBasisAt: null,
            },
          },
          { status: 409 },
        ),
      ),
    );
    renderTab();
    await openSheet(17);
    openAction('승인');
    passDoubleTapWindow();
    fireEvent.click(confirmDialog('승인').getByRole('button', { name: '승인' }));

    const shortcut = await screen.findByRole('button', { name: '충돌 사유로 거절' });
    expect(scrolled.some((text) => text.includes('승인할 수 없습니다'))).toBe(true);

    fireEvent.click(shortcut);
    const confirm = confirmDialog('거절').getByRole('button', { name: '거절' });
    expect(confirm).toBeEnabled();
    fireEvent.click(confirm);
    expect(actions).toEqual([]);

    passDoubleTapWindow();
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(actions).toEqual([
        { path: '17/reject', body: { reason: '학교 예약(교무처 14:00~15:00)과 시간이 겹쳐 승인이 어렵습니다.' } },
      ]),
    );
  });
});
