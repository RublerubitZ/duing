import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { AdminFederationFaqSummary } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { AdminFaqEditPage } from '@/app/admin/faqs/_pages/AdminFaqEditPage';
import { AdminFaqNewPage } from '@/app/admin/faqs/_pages/AdminFaqNewPage';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  useParams: () => ({ faqId: '3' }),
}));

/** FAQ 작성·수정의 모바일(768px 미만) 모양 — 저장이 꺼진 까닭과 실패 문구가 아래 고정 바에 있다. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const CATEGORY_GONE = 'FAQ 카테고리를 찾을 수 없습니다.';
const faq: AdminFederationFaqSummary = {
  id: 3, categoryId: 2, categoryName: '시설', question: '동아리방은 어떻게 빌리나요?', answer: '시설 예약에서 신청합니다.',
  pinned: false, published: true, sortOrder: 0, viewCount: 12, helpfulCount: 3, notHelpfulCount: 1,
  updatedAt: '2026-12-03T01:00:00Z',
};

let saves: unknown[] = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();
const server = setupServer(
  http.get('*/federation/faq-categories', () =>
    HttpResponse.json({ ok: true, message: null, data: [{ id: 2, name: '시설', sortOrder: 0 }] }),
  ),
  http.get('*/admin/federation/faqs', () =>
    HttpResponse.json({
      ok: true, message: null,
      data: { content: [faq], page: 0, size: 500, totalElements: 1, totalPages: 1, hasNext: false },
    }),
  ),
  http.post('*/admin/federation/faqs', async ({ request }) => {
    saves.push(await request.json());
    return HttpResponse.json({ ok: true, message: null, data: 4 }, { status: 201 });
  }),
  http.patch('*/admin/federation/faqs/3', async ({ request }) => {
    saves.push(await request.json());
    return HttpResponse.json({ ok: false, message: CATEGORY_GONE, data: null }, { status: 404 });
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
const saveBar = () => screen.getByRole('region', { name: 'FAQ 저장' });

describe('FAQ 작성·수정 — 모바일', () => {
  it('빈 칸이 있으면 바에 까닭을 적고, 다 적으면 사라지며 그대로 보낸다', async () => {
    renderPage(<AdminFaqNewPage />);
    const register = screen.getByRole('button', { name: '등록하기' });
    expect(saveBar()).toContainElement(register);
    expect(register).toBeDisabled();
    expect(within(saveBar()).getByText('카테고리를 고르고 질문과 답변을 적으면 등록할 수 있어요')).toBeInTheDocument();

    await screen.findByRole('option', { name: '시설' });
    await userEvent.selectOptions(screen.getByLabelText('카테고리'), '시설');
    fireEvent.change(screen.getByLabelText(/^답변/), { target: { value: '시설 예약에서 신청합니다.' } });
    const question = screen.getByLabelText(/^질문/);
    await userEvent.type(question, '어떻게 빌리나요?');
    expect(within(saveBar()).queryByText(/적으면/)).toBeNull();

    // 돌려도 쓰던 칸은 그대로다.
    isDesktop = true;
    act(() => widthListeners.forEach((notify) => notify()));
    expect(question).toHaveFocus();
    expect(question).toHaveValue('어떻게 빌리나요?');
    isDesktop = false;
    act(() => widthListeners.forEach((notify) => notify()));

    // 폼 안의 제출 버튼이라 Enter 로도 저장된다.
    await userEvent.type(question, '{Enter}');
    await waitFor(() => expect(push).toHaveBeenCalledWith('/admin/faqs'));
    expect(saves).toEqual([
      { categoryId: 2, question: '어떻게 빌리나요?', answer: '시설 예약에서 신청합니다.', pinned: false, published: true },
    ]);
  });

  it('수정이 실패하면 문구는 바에만 뜨고, 답변을 지우면 까닭을 저장으로 적는다', async () => {
    renderPage(<AdminFaqEditPage />);
    await userEvent.click(await screen.findByRole('button', { name: '수정 저장' }));
    expect(await within(saveBar()).findByRole('alert')).toHaveTextContent(CATEGORY_GONE);
    expect(screen.getAllByText(CATEGORY_GONE)).toHaveLength(1);

    fireEvent.change(screen.getByLabelText(/^답변/), { target: { value: ' ' } });
    expect(
      within(saveBar()).getByText('카테고리를 고르고 질문과 답변을 적으면 저장할 수 있어요'),
    ).toBeInTheDocument();
  });
});
