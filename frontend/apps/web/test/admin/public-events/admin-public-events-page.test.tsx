import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';
import type { AdminPublicEvent } from '@duing/types';

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));
vi.mock('@/app/_components/ImageUploader', () => ({ ImageUploader: ({ value }: { value: string }) => <output>{value}</output> }));

import { AdminPublicEventsPage } from '@/app/admin/public-events/_pages/AdminPublicEventsPage';

const BASE = 'http://localhost:8080/api/v1/admin/public-events';
const makeEvent = (overrides: Partial<AdminPublicEvent>): AdminPublicEvent => ({
  id: 5, clubId: 7, clubName: '소리터', clubActive: true, title: '정기공연', description: '누구나 오세요',
  startAt: '2027-03-13T18:00:00', endAt: '2027-03-13T20:00:00', location: '소극장',
  posterImageUrl: 'https://files.duings.com/event/5.jpg', linkUrl: null, status: 'PUBLIC', hiddenAt: null, hiddenReason: null,
  ...overrides,
});
const EVENTS = [
  makeEvent({}),
  makeEvent({ id: 4, title: '내린 전시', status: 'HIDDEN', hiddenAt: '2027-03-01T00:00:00Z', hiddenReason: '날짜 확인 필요' }),
  makeEvent({ id: 3, title: '쉬는 동아리 공연', clubActive: false, status: 'CLUB_INACTIVE' }),
];

let listQueries: string[] = [];
let sent: { method: string; path: string; body: unknown }[] = [];
const capture = async ({ request }: { request: Request }) => {
  sent.push({ method: request.method, path: new URL(request.url).pathname.replace('/api/v1/admin/public-events', ''), body: await request.json() });
  return new HttpResponse(null, { status: 204 });
};
const server = setupServer(
  http.get(BASE, ({ request }) => {
    listQueries.push(new URL(request.url).search);
    return HttpResponse.json({ ok: true, message: null, data: { content: EVENTS, page: 0, size: 20, totalElements: 3, totalPages: 1, hasNext: false } });
  }),
  http.patch(`${BASE}/:eventId/hidden`, capture),
  http.patch(`${BASE}/:eventId`, capture),
  http.post(`${BASE}/:eventId/delete`, capture),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  listQueries = [];
  sent = [];
});
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={createApiClient({ baseUrl: 'http://localhost:8080/api/v1' })}>
        <AdminPublicEventsPage />
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return queryClient;
}

// 이 뒤의 목록 요청에 다른 내용을 준다 — 그사이 동아리가 행사를 고친 경우.
const serveList = (content: AdminPublicEvent[], ready: Promise<void> = Promise.resolve()) =>
  server.use(
    http.get(BASE, async () => {
      await ready;
      return HttpResponse.json({ ok: true, message: null, data: { content, page: 0, size: 20, totalElements: content.length, totalPages: 1, hasNext: false } });
    }),
  );

const row = async (title: string) => within(await screen.findByRole('row', { name: new RegExp(title) }));
const openAction = async (title: string, action: string) => {
  await userEvent.click((await row(title)).getByRole('button', { name: action }));
  return within(await screen.findByRole('dialog'));
};

describe('총동연 — 동아리 행사 관리', () => {
  it('상태를 보이고, 줄 버튼은 내림 여부로만 갈린다', async () => {
    renderPage();
    const open = await row('정기공연');
    expect(open.getByText('공개 중')).toBeInTheDocument();
    expect(open.getByRole('button', { name: '공개 내리기' })).toBeInTheDocument();

    const hidden = await row('내린 전시');
    expect(hidden.getByText('내림')).toBeInTheDocument();
    expect(hidden.getByRole('button', { name: '다시 공개' })).toBeInTheDocument();
    expect(hidden.queryByRole('button', { name: '공개 내리기' })).not.toBeInTheDocument();
    expect((await row('쉬는 동아리 공연')).getByText('동아리 운영 중단')).toBeInTheDocument();
  });

  it('상태와 동아리 이름으로 거른다', async () => {
    renderPage();
    await row('정기공연');
    await userEvent.click(screen.getByRole('button', { name: '내림' }));
    await userEvent.type(screen.getByRole('searchbox', { name: '동아리 이름으로 찾기' }), '소리');

    await waitFor(() => expect(new URLSearchParams(listQueries.at(-1)).get('clubName')).toBe('소리'));
    expect(new URLSearchParams(listQueries.at(-1)).get('status')).toBe('HIDDEN');
  });

  it('제목을 누르면 내린 행사도 내용과 사유를 본다', async () => {
    renderPage();
    const dialog = await openAction('내린 전시', '내린 전시');
    expect(dialog.getByText('누구나 오세요')).toBeInTheDocument();
    expect(dialog.getByText(/날짜 확인 필요/)).toBeInTheDocument();
  });

  it('공개 내리기는 사유를 적어야 되고, 공백만으로는 안 된다', async () => {
    renderPage();
    const dialog = await openAction('정기공연', '공개 내리기');
    const confirm = dialog.getByRole('button', { name: '공개 내리기' });
    expect(dialog.getByText(/동아리 운영진에게 그대로 보여요/)).toBeInTheDocument();
    expect(confirm).toBeDisabled();
    await userEvent.type(dialog.getByRole('textbox', { name: /사유/ }), '   ');
    expect(confirm).toBeDisabled();
    await userEvent.type(dialog.getByRole('textbox', { name: /사유/ }), '날짜가 달라요');
    await userEvent.click(confirm);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sent).toEqual([{ method: 'PATCH', path: '/5/hidden', body: { hidden: true, reason: '날짜가 달라요' } }]);
  });

  it('다시 공개는 사유 없이 된다', async () => {
    renderPage();
    const dialog = await openAction('내린 전시', '다시 공개');
    expect(dialog.queryByRole('textbox')).not.toBeInTheDocument();
    await userEvent.click(dialog.getByRole('button', { name: '다시 공개' }));

    await waitFor(() => expect(sent).toEqual([{ method: 'PATCH', path: '/4/hidden', body: { hidden: false } }]));
  });

  it('삭제는 부원 일정에서도 사라진다고 알리고 내리기를 권한다', async () => {
    renderPage();
    const dialog = await openAction('정기공연', '삭제');
    expect(dialog.getByText(/부원 일정에서도 사라지고 되돌릴 수 없어요/)).toBeInTheDocument();
    expect(dialog.getByText(/공개 내리기/)).toBeInTheDocument();
    expect(dialog.getByText(/아직 알림이 가지 않아요. 동아리에 직접 알려 주세요/)).toBeInTheDocument();
    await userEvent.type(dialog.getByRole('textbox', { name: /사유/ }), '중복 등록');
    await userEvent.click(dialog.getByRole('button', { name: '삭제' }));

    await waitFor(() => expect(sent).toEqual([{ method: 'POST', path: '/5/delete', body: { reason: '중복 등록' } }]));
  });

  it('운영 중단된 동아리는 알림이 가지 않는다고 알린다', async () => {
    renderPage();
    const dialog = await openAction('쉬는 동아리 공연', '공개 내리기');
    expect(dialog.getByText(/운영 중단된 동아리라 알림이 가지 않아요. 기록에는 남아요/)).toBeInTheDocument();
  });

  it('다른 관리자가 먼저 처리했으면 창에 이유를 남기고 목록을 다시 받는다', async () => {
    server.use(
      http.patch(`${BASE}/:eventId/hidden`, () =>
        HttpResponse.json({ ok: false, message: '이미 처리된 행사입니다. 새로고침한 뒤 다시 확인해 주세요.', data: null }, { status: 409 }),
      ),
    );
    renderPage();
    const dialog = await openAction('정기공연', '공개 내리기');
    await userEvent.type(dialog.getByRole('textbox', { name: /사유/ }), '날짜가 달라요');
    await userEvent.click(dialog.getByRole('button', { name: '공개 내리기' }));

    expect(await dialog.findByRole('alert')).toHaveTextContent('이미 처리된 행사입니다');
    await waitFor(() => expect(listQueries).toHaveLength(2));
  });

  it('수정은 작성 창에서 공개 스위치 대신 사유를 받는다', async () => {
    renderPage();
    const dialog = await openAction('정기공연', '수정');
    expect(dialog.queryByRole('switch')).not.toBeInTheDocument();
    // 공식 행사 안내와 삭제 고지는 동아리에게 하는 말이다.
    expect(dialog.queryByText(/공식 행사/)).not.toBeInTheDocument();
    expect(dialog.getByRole('button', { name: '저장' })).toBeDisabled();
    await userEvent.type(dialog.getByRole('textbox', { name: /사유/ }), '장소 표기 수정');
    await userEvent.click(dialog.getByRole('button', { name: '저장' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(sent).toEqual([{
      method: 'PATCH',
      path: '/5',
      body: {
        title: '정기공연', description: '누구나 오세요', startAt: '2027-03-13T18:00:00', endAt: '2027-03-13T20:00:00',
        location: '소극장', posterImageUrl: 'https://files.duings.com/event/5.jpg', linkUrl: '', reason: '장소 표기 수정',
      },
    }]);
  });

  it('목록을 열어 둔 사이 동아리가 고친 내용으로 수정 창을 채운다', async () => {
    renderPage();
    await row('정기공연');
    serveList([makeEvent({ location: '대강당' })]);
    const dialog = await openAction('정기공연', '수정');

    expect(dialog.getByDisplayValue('대강당')).toBeInTheDocument();
    expect(dialog.queryByDisplayValue('소극장')).not.toBeInTheDocument();
  });

  it('다시 받지 못하면 수정 창을 열지 않고 오류를 보인다', async () => {
    renderPage();
    const event = await row('정기공연');
    server.use(http.get(BASE, () => HttpResponse.json({ ok: false, message: '오류', data: null }, { status: 500 })));
    await userEvent.click(event.getByRole('button', { name: '수정' }));

    expect(await screen.findByText('목록을 불러오지 못했습니다.')).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    // 받아 둔 표는 남아 있어 바로 다시 누를 수 있다.
    expect((await row('정기공연')).getByRole('button', { name: '수정' })).toBeInTheDocument();
  });

  it('다시 받는 동안 받아 둔 다른 탭으로 바꾸면 수정 창을 열지 않는다', async () => {
    renderPage();
    await row('정기공연');
    await userEvent.click(screen.getByRole('button', { name: '공개 중' }));
    await waitFor(() => expect(listQueries).toHaveLength(2));
    await row('정기공연');
    await userEvent.click(screen.getByRole('button', { name: '전체' }));
    const event = await row('정기공연');

    let respond = () => {};
    const held = new Promise<void>((resolve) => {
      respond = resolve;
    });
    serveList([makeEvent({ title: '정기공연(장소 변경)', location: '대강당' })], held);
    await userEvent.click(event.getByRole('button', { name: '수정' }));
    await userEvent.click(screen.getByRole('button', { name: '공개 중' }));
    respond();

    // 전체 탭에 새 목록이 와 있으면 '수정' 이 기다리던 응답은 끝난 것이다.
    await userEvent.click(screen.getByRole('button', { name: '전체' }));
    await row('장소 변경');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('검색어를 바꾼 직후 누른 수정은, 다시 받는 동안 받아 둔 검색 결과로 바뀌면 창을 열지 않는다', async () => {
    const queryClient = renderPage();
    await row('정기공연');
    const search = screen.getByRole('searchbox', { name: '동아리 이름으로 찾기' });
    serveList([makeEvent({ title: '정기공연(검색 결과)' })]);
    fireEvent.change(search, { target: { value: '소리' } });
    await row('검색 결과');
    fireEvent.change(search, { target: { value: '' } });
    await row('내린 전시');
    const edit = (await row('정기공연')).getByRole('button', { name: '수정' });

    let respond = () => {};
    const held = new Promise<void>((resolve) => {
      respond = resolve;
    });
    serveList([makeEvent({ location: '대강당' })], held);
    // 검색어는 250ms 뒤에 조회에 닿는다 — 그 전에 누르도록 사이에 기다림을 두지 않는다.
    fireEvent.change(search, { target: { value: '소리' } });
    fireEvent.click(edit);
    await row('검색 결과');
    expect(queryClient.isFetching()).toBe(1);
    respond();

    await waitFor(() => expect(queryClient.isFetching()).toBe(0));
    // '수정' 이 이어서 할 일까지 끝나게 한 번 비운다.
    await act(async () => {});
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('수정 창에 가려진 줄 버튼이 키보드로 눌려도 적던 내용이 남는다', async () => {
    renderPage();
    const dialog = await openAction('정기공연', '수정');
    await userEvent.type(dialog.getByRole('textbox', { name: /사유/ }), '장소 표기 수정');
    const coveredDelete = (await row('정기공연')).getByRole('button', { name: '삭제' });
    act(() => coveredDelete.focus());
    await userEvent.keyboard('{Enter}');

    expect(screen.queryByRole('dialog', { name: '행사를 지울까요?' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: '행사 수정' })).toBeInTheDocument();
    expect(dialog.getByRole('textbox', { name: /사유/ })).toHaveValue('장소 표기 수정');
  });

  it('다시 받는 동안 다른 창을 열면 수정 창이 그 창을 바꿔치지 않는다', async () => {
    renderPage();
    const event = await row('정기공연');
    let respond = () => {};
    const held = new Promise<void>((resolve) => {
      respond = resolve;
    });
    serveList([makeEvent({ location: '대강당' })], held);
    await userEvent.click(event.getByRole('button', { name: '수정' }));
    const dialog = await openAction('내린 전시', '삭제');
    await userEvent.type(dialog.getByRole('textbox', { name: /사유/ }), '중복 등록');
    respond();

    // 새 목록이 그려진 뒤(내린 전시가 빠짐)에도 삭제 창과 적던 사유가 남아 있다.
    await waitFor(() => expect(screen.queryByText('내린 전시', { selector: 'td button' })).not.toBeInTheDocument());
    expect(screen.getByRole('dialog', { name: '행사를 지울까요?' })).toBeInTheDocument();
    expect(dialog.getByRole('textbox', { name: /사유/ })).toHaveValue('중복 등록');
  });
});

describe('총동연 — 동아리 행사 관리, 쪽이 사라질 때', () => {
  // 서버처럼 20건씩 자른다. id 가 큰 행사가 앞이라 마지막 쪽에는 '행사 1' 이 남는다.
  let stored: AdminPublicEvent[] = [];
  const store = (count: number) => {
    stored = Array.from({ length: count }, (_, index) => makeEvent({ id: count - index, title: `행사 ${count - index}번` }));
  };
  const servePages = () =>
    server.use(
      http.get(BASE, ({ request }) => {
        const page = Number(new URL(request.url).searchParams.get('page') ?? 0);
        return HttpResponse.json({
          ok: true,
          message: null,
          data: {
            content: stored.slice(page * 20, (page + 1) * 20), page, size: 20,
            totalElements: stored.length, totalPages: Math.ceil(stored.length / 20), hasNext: false,
          },
        });
      }),
    );
  const goToPage = async (pageNumber: string) => userEvent.click(await screen.findByRole('button', { name: pageNumber }));
  const currentPage = () => screen.getByRole('navigation', { name: '페이지' }).querySelector('[aria-current="page"]')?.textContent;

  it('마지막 쪽의 하나 남은 행사를 지우면 앞 쪽 목록이 보인다', async () => {
    store(21);
    servePages();
    server.use(
      http.post(`${BASE}/:eventId/delete`, ({ params }) => {
        stored = stored.filter((event) => event.id !== Number(params.eventId));
        return new HttpResponse(null, { status: 204 });
      }),
    );
    renderPage();
    await goToPage('2');
    const dialog = await openAction('행사 1번', '삭제');
    await userEvent.type(dialog.getByRole('textbox', { name: /사유/ }), '중복 등록');
    await userEvent.click(dialog.getByRole('button', { name: '삭제' }));

    expect(await screen.findByRole('row', { name: /행사 21번/ })).toBeInTheDocument();
    // 머리글 줄과 행사 20건.
    expect(screen.getAllByRole('row')).toHaveLength(21);
  });

  it('첫 쪽이 아니라 남은 마지막 쪽으로 간다', async () => {
    store(41);
    servePages();
    const queryClient = renderPage();
    await goToPage('3');
    await row('행사 1번');
    stored = stored.slice(0, 40);
    await act(() => queryClient.invalidateQueries());

    await row('행사 2번');
    expect(currentPage()).toBe('2');
  });

  it('받아 둔 옛 목록이 쪽이 없다고 해도, 다시 받는 동안에는 고른 쪽에 머문다', async () => {
    store(21);
    servePages();
    const queryClient = renderPage();
    await goToPage('2');
    await row('행사 1번');
    const removed = stored.slice(20);
    stored = stored.slice(0, 20);
    await act(() => queryClient.invalidateQueries());
    await row('행사 21번');

    // 행사가 다시 늘어 2쪽이 생겼다 — 2쪽 자리에는 '1쪽뿐' 이라던 응답이 남아 있다.
    stored = [...stored, ...removed];
    await act(() => queryClient.invalidateQueries());
    await goToPage('2');

    await row('행사 1번');
    expect(currentPage()).toBe('2');
  });
});
