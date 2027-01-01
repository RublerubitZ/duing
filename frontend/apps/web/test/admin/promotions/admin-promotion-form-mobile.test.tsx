import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { AdminPromotionForm } from '@/app/admin/promotions/_components/AdminPromotionForm';
import { AdminPromotionNewPage } from '@/app/admin/promotions/_pages/AdminPromotionNewPage';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
}));

/** 홍보 배너 작성의 모바일(768px 미만) 모양 — 미리보기가 맨 위, 저장 버튼과 실패 문구가 아래 고정 바에 있다. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
let saves: unknown[] = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();
const server = setupServer(
  http.post('*/admin/promotions', async ({ request }) => {
    saves.push(await request.json());
    return HttpResponse.json({ ok: true, message: null, data: 9 }, { status: 201 });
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
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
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
const saveBar = () => screen.getByRole('region', { name: '배너 저장' });

describe('홍보 배너 작성 — 모바일', () => {
  it.each([
    ['모바일', false],
    ['데스크탑', true],
  ])('%s — 저장 버튼은 폼 안에 하나뿐이고 같은 내용으로 보낸다', async (_name, desktop) => {
    isDesktop = desktop;
    renderPage(<AdminPromotionNewPage />);
    fireEvent.change(screen.getByLabelText(/^제목/), { target: { value: '겨울 정기 공연' } });
    await userEvent.click(screen.getByRole('radio', { name: '기간 노출' }));
    fireEvent.change(screen.getByLabelText('종료'), { target: { value: '2027-01-10T18:00' } });

    const register = screen.getByRole('button', { name: '배너 등록' });
    expect(register.closest('form')).not.toBeNull();
    if (desktop) expect(screen.queryByRole('region', { name: '배너 저장' })).toBeNull();
    else expect(saveBar()).toContainElement(register);
    await userEvent.click(register);

    await waitFor(() => expect(push).toHaveBeenCalledWith('/admin/promotions'));
    expect(saves).toEqual([
      {
        title: '겨울 정기 공연', bannerImageUrl: null, linkUrl: null, noticeId: null, clubId: null, active: true,
        displayOrder: 0, palette: 'INK', tag: null, subtitle: null, ctaLabel: null, emoji: null,
        startAt: null, endAt: '2027-01-10T18:00', renderMode: 'SYSTEM_COMPOSED', imageAltText: null,
      },
    ]);
  });

  it('미리보기는 모양만 맨 위로 올리고, 돌려도 쓰던 칸의 값과 초점이 남는다', async () => {
    renderPage(<AdminPromotionNewPage />);
    const title = screen.getByLabelText<HTMLInputElement>(/^제목/);
    await userEvent.type(title, '공연');
    const preview = screen.getByText('미리보기').parentElement;
    expect(preview).toHaveClass('max-md:order-first');
    expect(preview?.parentElement).toHaveClass('max-md:flex', 'max-md:flex-col');
    expect(preview).toHaveTextContent('공연');

    isDesktop = true;
    act(() => widthListeners.forEach((notify) => notify()));
    expect(title).toHaveFocus();
    expect(title).toHaveValue('공연');
  });

  it('저장하는 동안 버튼을 잠그고, 실패 문구는 바에만 뜬다', () => {
    renderPage(
      <AdminPromotionForm mode="create" isSubmitting errorMessage="title: 제목은 필수입니다." onSubmit={vi.fn()} />,
    );
    expect(within(saveBar()).getByRole('button', { name: '배너 등록' })).toBeDisabled();
    expect(within(saveBar()).getByRole('alert')).toHaveTextContent('title: 제목은 필수입니다.');
    expect(screen.getAllByText('title: 제목은 필수입니다.')).toHaveLength(1);
  });
});
