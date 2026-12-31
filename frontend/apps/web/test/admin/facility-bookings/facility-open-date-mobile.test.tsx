import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { http, HttpResponse } from 'msw';
import { setupServer } from 'msw/node';

import type { AdminFacility } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { FacilityOpenDateTab } from '@/app/admin/facility-bookings/_tabs/FacilityOpenDateTab';

/** 오픈일 설정의 모바일(768px 미만) 모양 — 시설 한 줄과 날짜 시트. 데스크탑은 facility-open-date-tab.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });

let facilities: AdminFacility[] = [];
let patches: { target: string; body: unknown }[] = [];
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

const applyWindow = (body: unknown, facilityId?: number) => {
  const { bookingOpenDate, bookingCloseDate } = Object(body);
  facilities = facilities.map((facility) =>
    facilityId === undefined || facility.id === facilityId ? { ...facility, bookingOpenDate, bookingCloseDate } : facility,
  );
};
const server = setupServer(
  http.get('*/admin/facilities', () => HttpResponse.json({ ok: true, message: null, data: facilities })),
  // 리터럴 경로를 먼저 등록한다 — `:facilityId` 가 'booking-open-date' 를 삼키지 않게.
  http.patch('*/admin/facilities/booking-open-date', async ({ request }) => {
    const body = await request.json();
    patches.push({ target: 'all', body });
    applyWindow(body);
    return new HttpResponse(null, { status: 204 });
  }),
  http.patch('*/admin/facilities/:facilityId/booking-open-date', async ({ request, params }) => {
    const body = await request.json();
    patches.push({ target: String(params.facilityId), body });
    await gate;
    applyWindow(body, Number(params.facilityId));
    return new HttpResponse(null, { status: 204 });
  }),
);
const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 창은 열린 직후의 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00+09:00') });
  facilities = [
    { id: 10, roomName: '공연장', location: '학생회관 1층', bookingOpenDate: '2026-12-01', bookingCloseDate: null },
    { id: 11, roomName: '세미나실', location: null, bookingOpenDate: null, bookingCloseDate: null },
  ];
  patches = [];
  gate = null;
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
  // 열린 직후의 누름을 삼키는 리스너는 때가 지난 뒤 첫 누름에서 떨어진다 — 남기면 같은 시각에서 시작하는 다음 테스트의 누름을 삼킨다.
  passDoubleTapWindow();
  fireEvent.click(document.body);
  vi.useRealTimers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const renderTab = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <FacilityOpenDateTab />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
};
const row = (roomName: string) => screen.findByRole('button', { name: new RegExp(`^${roomName}`) });
const openSheet = async (roomName: string) => {
  const rowButton = await row(roomName);
  rowButton.focus();
  fireEvent.click(rowButton);
  const sheet = within(await screen.findByRole('dialog', { name: roomName }));
  passDoubleTapWindow();
  return sheet;
};
/** 시트 위에 뜬 확인 창 — 이름이 시설명으로 같아 `확인` 버튼으로 가른다. */
const confirmButton = () => screen.findByRole('button', { name: '확인' });

describe('오픈일 설정 — 모바일', () => {
  it('시설 한 줄에 이름·위치·지금 예약 창을 연도까지 보인다', async () => {
    renderTab();

    expect(await row('공연장')).toHaveAccessibleName('공연장 학생회관 1층 2026-12-01 ~ 익월 말일');
    expect(await row('세미나실')).toHaveAccessibleName('세미나실 닫힘');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('시트를 닫아도 적던 날짜가 남고, 저장된 값과 다르면 줄에 저장 안 됨을 적는다', async () => {
    renderTab();
    const sheet = await openSheet('공연장');
    expect(sheet.getByText('학생회관 1층 · 지금 2026-12-01 ~ 익월 말일')).toBeInTheDocument();
    fireEvent.change(sheet.getByLabelText('마감일 (선택)'), { target: { value: '2027-01-10' } });
    fireEvent.click(sheet.getByRole('button', { name: '창 닫기' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await row('공연장')).toHaveAccessibleName('공연장 학생회관 1층 2026-12-01 ~ 익월 말일 저장 안 됨');
    await waitFor(async () => expect(await row('공연장')).toHaveFocus());
    expect(patches).toEqual([]);

    passDoubleTapWindow();
    const reopened = await openSheet('공연장');
    expect(reopened.getByLabelText('오픈일')).toHaveValue('2026-12-01');
    expect(reopened.getByLabelText('마감일 (선택)')).toHaveValue('2027-01-10');
    // 저장된 값으로 되돌리면 표시도 사라진다.
    fireEvent.change(reopened.getByLabelText('마감일 (선택)'), { target: { value: '' } });
    expect(screen.queryByText('저장 안 됨')).not.toBeInTheDocument();
  });

  it('저장은 값이 바뀌었고 둘 다 비지 않았을 때만 켜지고, 닫힌 시설에는 예약 닫기가 없다', async () => {
    renderTab();
    const sheet = await openSheet('공연장');
    const save = sheet.getByRole('button', { name: '저장' });
    expect(save).toBeDisabled();
    fireEvent.change(sheet.getByLabelText('오픈일'), { target: { value: '2027-01-02' } });
    expect(save).toBeEnabled();
    fireEvent.change(sheet.getByLabelText('오픈일'), { target: { value: '' } });
    expect(save).toBeDisabled();
    expect(sheet.getByRole('button', { name: '예약 닫기' })).toBeEnabled();
    fireEvent.click(sheet.getByRole('button', { name: '창 닫기' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());

    passDoubleTapWindow();
    expect((await openSheet('세미나실')).queryByRole('button', { name: '예약 닫기' })).not.toBeInTheDocument();
  });

  it('저장하면 확인 창을 거쳐 두 날짜를 보내고, 보내는 동안 닫히지 않으며, 끝나면 둘 다 닫고 그 줄로 초점을 돌려준다', async () => {
    holdRequests();
    renderTab();
    const sheet = await openSheet('공연장');
    fireEvent.change(sheet.getByLabelText('마감일 (선택)'), { target: { value: '2027-01-10' } });
    fireEvent.click(sheet.getByRole('button', { name: '저장' }));

    // 저장을 두 번 두드린 둘째 누름이 확인 버튼에 떨어져도 보내지 않는다.
    fireEvent.click(await confirmButton());
    expect(await confirmButton()).toBeEnabled();
    passDoubleTapWindow();
    fireEvent.click(await confirmButton());
    await waitFor(() =>
      expect(patches).toEqual([{ target: '10', body: { bookingOpenDate: '2026-12-01', bookingCloseDate: '2027-01-10' } }]),
    );
    fireEvent.keyDown(document.activeElement ?? document.body, { key: 'Escape' });
    expect(await confirmButton()).toBeDisabled();
    // 뒤에 깔린 시트의 버튼도 함께 잠긴다.
    expect(screen.getByRole('button', { name: '저장', hidden: true })).toBeDisabled();
    expect(screen.getByRole('button', { name: '창 닫기', hidden: true })).toBeDisabled();

    openGate();
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    await waitFor(async () =>
      expect(await row('공연장')).toHaveAccessibleName('공연장 학생회관 1층 2026-12-01 ~ 2027-01-10'),
    );
    await waitFor(async () => expect(await row('공연장')).toHaveFocus());
  });

  it('예약 닫기는 적던 날짜와 상관없이 두 날짜를 비워 보낸다', async () => {
    renderTab();
    const sheet = await openSheet('공연장');
    fireEvent.change(sheet.getByLabelText('오픈일'), { target: { value: '2027-01-02' } });
    fireEvent.click(sheet.getByRole('button', { name: '예약 닫기' }));
    await confirmButton();
    passDoubleTapWindow();
    fireEvent.click(await confirmButton());

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(patches).toEqual([{ target: '10', body: { bookingOpenDate: null, bookingCloseDate: null } }]);
    await waitFor(async () => expect(await row('공연장')).toHaveAccessibleName('공연장 학생회관 1층 닫힘'));
  });

  it('저장이 거절되면 두 창을 그대로 두고, 취소하면 적던 날짜가 있는 시트로 돌아온다', async () => {
    server.use(
      http.patch('*/admin/facilities/:facilityId/booking-open-date', () =>
        HttpResponse.json({ ok: false, message: '예약 마감일은 오픈일보다 빠를 수 없습니다.', data: null }, { status: 400 }),
      ),
    );
    renderTab();
    const sheet = await openSheet('공연장');
    fireEvent.change(sheet.getByLabelText('마감일 (선택)'), { target: { value: '2026-11-01' } });
    fireEvent.click(sheet.getByRole('button', { name: '저장' }));
    await confirmButton();
    passDoubleTapWindow();
    fireEvent.click(await confirmButton());
    expect(await screen.findByText('예약 마감일은 오픈일보다 빠를 수 없습니다.')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    await waitFor(() => expect(screen.queryByRole('button', { name: '확인' })).not.toBeInTheDocument());
    const remaining = within(screen.getByRole('dialog', { name: '공연장' }));
    expect(remaining.getByLabelText('마감일 (선택)')).toHaveValue('2026-11-01');
    expect(remaining.getByRole('button', { name: '저장' })).toBeEnabled();
  });

  it('모든 시설에 적용하면 시설별로 적던 날짜를 버린다', async () => {
    renderTab();
    const sheet = await openSheet('공연장');
    fireEvent.change(sheet.getByLabelText('오픈일'), { target: { value: '2027-01-02' } });
    fireEvent.click(sheet.getByRole('button', { name: '창 닫기' }));
    expect(await screen.findByText('저장 안 됨')).toBeInTheDocument();

    passDoubleTapWindow();
    fireEvent.change(await screen.findByLabelText('전체 적용 오픈일'), { target: { value: '2027-01-05' } });
    fireEvent.click(await screen.findByRole('button', { name: '모든 시설에 적용' }));
    await confirmButton();
    passDoubleTapWindow();
    fireEvent.click(await confirmButton());

    await waitFor(async () => expect(await row('세미나실')).toHaveAccessibleName('세미나실 2027-01-05 ~ 익월 말일'));
    expect(patches).toEqual([{ target: 'all', body: { bookingOpenDate: '2027-01-05', bookingCloseDate: null } }]);
    expect(screen.queryByText('저장 안 됨')).not.toBeInTheDocument();
  });

  it('화면이 넓어지면 시트를 닫고 적던 날짜를 표에 그대로 옮긴다', async () => {
    renderTab();
    const sheet = await openSheet('공연장');
    fireEvent.change(sheet.getByLabelText('오픈일'), { target: { value: '2027-01-02' } });
    const resizeTo = (desktop: boolean) => {
      isDesktop = desktop;
      act(() => widthListeners.forEach((notify) => notify()));
    };

    resizeTo(true);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getByLabelText('공연장 오픈일')).toHaveValue('2027-01-02');
    resizeTo(false);
    expect(await row('공연장')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
