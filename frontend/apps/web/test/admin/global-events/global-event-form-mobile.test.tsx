import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { AdminGlobalEventDetail } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { AdminGlobalEventEditPage } from '@/app/admin/global-events/_pages/AdminGlobalEventEditPage';
import { AdminGlobalEventNewPage } from '@/app/admin/global-events/_pages/AdminGlobalEventNewPage';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  useParams: () => ({ eventId: '5' }),
}));

/** 글로벌 이벤트 작성·수정의 모바일(768px 미만) 모양 — 저장 버튼과 실패 문구가 아래 고정 바에 있다. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
// 다른 관리자가 먼저 지운 이벤트를 저장하면 서버가 내는 문구.
const EVENT_GONE = '글로벌 이벤트를 찾을 수 없습니다.';
const event: AdminGlobalEventDetail = {
  id: 5, title: '동아리 박람회', description: null, startAt: '2027-03-10T10:00:00', endAt: '2027-03-12T18:00:00',
  location: null, linkUrl: null, coverImageUrl: null, category: 'FAIR', createdBy: { id: 1, name: '총동연' },
  createdAt: '2026-12-20T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z',
};

let saves: unknown[] = [];
let isDesktop = false;
const server = setupServer(
  http.get('*/admin/global-events/5', () => HttpResponse.json({ ok: true, message: null, data: event })),
  http.patch('*/admin/global-events/5', () =>
    HttpResponse.json({ ok: false, message: EVENT_GONE, data: null }, { status: 404 }),
  ),
  http.post('*/admin/global-events', async ({ request }) => {
    saves.push(await request.json());
    return HttpResponse.json({ ok: true, message: null, data: 5 }, { status: 201 });
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  saves = [];
  isDesktop = false;
  push.mockClear();
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  server.resetHandlers();
  vi.unstubAllGlobals();
});
afterAll(() => server.close());

const renderPage = (page: ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>{page}</ApiClientProvider>
    </QueryClientProvider>,
  );
};
const saveBar = () => screen.getByRole('region', { name: '이벤트 저장' });

describe('글로벌 이벤트 작성·수정 — 모바일', () => {
  it.each([
    ['모바일', false],
    ['데스크탑', true],
  ])('%s — 저장 버튼은 폼 안에 하나뿐이고 같은 내용으로 보낸다', async (_name, desktop) => {
    isDesktop = desktop;
    renderPage(<AdminGlobalEventNewPage />);
    await userEvent.selectOptions(screen.getByLabelText('카테고리'), 'FAIR');
    fireEvent.change(screen.getByLabelText(/^제목/), { target: { value: '동아리 박람회' } });
    fireEvent.change(screen.getByLabelText('시작 일시'), { target: { value: '2027-03-10T10:00' } });
    fireEvent.change(screen.getByLabelText('종료 일시'), { target: { value: '2027-03-12T18:00' } });

    const register = screen.getByRole('button', { name: '등록하기' });
    expect(register.closest('form')).not.toBeNull();
    if (desktop) expect(screen.queryByRole('region', { name: '이벤트 저장' })).toBeNull();
    else expect(saveBar()).toContainElement(register);
    await userEvent.click(register);

    await waitFor(() => expect(push).toHaveBeenCalledWith('/admin/global-events'));
    expect(saves).toEqual([
      { title: '동아리 박람회', startAt: '2027-03-10T10:00:00', endAt: '2027-03-12T18:00:00', category: 'FAIR' },
    ]);
  });

  it('입력이 틀려 보내지 못하면 까닭을 바에도 적는다', async () => {
    renderPage(<AdminGlobalEventEditPage />);
    fireEvent.change(await screen.findByLabelText('종료 일시'), { target: { value: '2027-03-09T18:00' } });
    await userEvent.click(screen.getByRole('button', { name: '저장하기' }));
    expect(within(saveBar()).getByRole('alert')).toHaveTextContent('종료 시각은');
  });

  it('저장이 실패하면 문구는 바에만 뜬다', async () => {
    renderPage(<AdminGlobalEventEditPage />);
    await userEvent.click(await screen.findByRole('button', { name: '저장하기' }));

    expect(await within(saveBar()).findByRole('alert')).toHaveTextContent(EVENT_GONE);
    expect(screen.getAllByText(EVENT_GONE)).toHaveLength(1);
    expect(push).not.toHaveBeenCalled();
  });
});
