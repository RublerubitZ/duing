import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { AdminFederationInquiryDetail } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { AdminInquiryDetailPage } from '@/app/admin/inquiries/[inquiryId]/_pages/AdminInquiryDetailPage';
import { AdminInquiriesListPage } from '@/app/admin/inquiries/_pages/AdminInquiriesListPage';
import { ToastProvider } from '@/app/_components/toast/ToastProvider';

vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  usePathname: () => '/admin/inquiries',
  useRouter: () => ({ push: vi.fn(), replace: vi.fn() }),
}));
vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('@/app/_lib/useGuardedRouter', () => ({
  useGuardedRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
}));

/** 1:1 문의의 모바일(768px 미만) 모양 — 카드 목록·검색 칸·상태별 고정 바. 버전 충돌 처리는 admin-inquiry-detail.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });
const ANSWER = { content: '평일 저녁에 쓸 수 있어요.', answeredAt: '2026-12-27T06:00:00Z', updatedAt: '2026-12-27T06:00:00Z' };

const makeInquiry = (overrides: Partial<AdminFederationInquiryDetail> = {}): AdminFederationInquiryDetail => ({
  id: 7, title: '동아리방 대관은 어디서 하나요?', content: '저녁에도 쓸 수 있는지 궁금합니다.', status: 'RECEIVED',
  version: 3, authorName: '이준호', authorStudentId: '20269102', createdAt: '2026-12-27T05:20:00Z',
  answeredAt: null, closedReason: null, answer: null, attachments: [], ...overrides,
});

let inquiry = makeInquiry();
let listRequests: string[] = [];
let changes: Array<{ path: string; body: unknown }> = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();
const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const record = async (request: Request) => {
  const body: unknown = await request.json();
  changes.push({ path: new URL(request.url).pathname.replace('/api/v1', ''), body });
  return isRecord(body) ? body : {};
};

const server = setupServer(
  http.get('*/admin/federation/inquiries', ({ request }) => {
    listRequests.push(new URL(request.url).search);
    return json({ content: [inquiry], page: 0, size: 20, totalElements: 3, totalPages: 1, hasNext: false });
  }),
  http.get('*/admin/federation/inquiries/7', () => json(inquiry)),
  http.patch('*/admin/federation/inquiries/7/status', async ({ request }) => {
    const { status, closedReason } = await record(request);
    if (status === 'IN_PROGRESS' || status === 'RECEIVED' || status === 'CLOSED') {
      inquiry = { ...inquiry, status, closedReason: typeof closedReason === 'string' ? closedReason : null };
    }
    return json(null);
  }),
  http.post('*/admin/federation/inquiries/7/answer', async ({ request }) => {
    await record(request);
    inquiry = { ...inquiry, status: 'ANSWERED', answer: ANSWER };
    return json(ANSWER);
  }),
  http.patch('*/admin/federation/inquiries/7/answer', async ({ request }) => {
    await record(request);
    return json(ANSWER);
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 종료 창과 답변 저장은 열린 직후의 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-28T12:00:00+09:00') });
  inquiry = makeInquiry();
  listRequests = [];
  changes = [];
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

const renderPage = (page: ReactElement) => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={queryClient}>
      <ApiClientProvider client={apiClient}>
        <ToastProvider>{page}</ToastProvider>
      </ApiClientProvider>
    </QueryClientProvider>,
  );
  return queryClient;
};
const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);
const resizeTo = (desktop: boolean) => {
  isDesktop = desktop;
  act(() => widthListeners.forEach((notify) => notify()));
};
const queryBar = () => screen.queryByRole('region', { name: '문의 처리' });
const answerInput = () => screen.findByRole('textbox', { name: '답변 내용' });

describe('1:1 문의 목록 — 모바일', () => {
  it('표 대신 카드 하나가 상세 링크이고 표에 있던 값을 보여 준다', async () => {
    renderPage(<AdminInquiriesListPage />);

    const card = await screen.findByRole('link');
    expect(card).toHaveAttribute('href', '/admin/inquiries/7');
    ['동아리방 대관은 어디서 하나요?', '접수', '이준호 · 20269102', '2026.12.27 14:20'].forEach((text) =>
      expect(within(card).getByText(text)).toBeInTheDocument(),
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('접수 알약에 건수가 붙고, 돋보기 버튼은 검색이라는 이름으로 검색어를 보낸다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminInquiriesListPage />);
    expect(await screen.findByRole('button', { name: /^접수\s*3$/ })).toBeInTheDocument();

    await user.type(screen.getByRole('searchbox'), '대관');
    await user.click(screen.getByRole('button', { name: '검색' }));

    await waitFor(() => expect(new URLSearchParams(listRequests.at(-1)).get('keyword')).toBe('대관'));
  });

  it('조건에 맞는 문의가 없으면 안내 한 줄만 보인다', async () => {
    server.use(
      http.get('*/admin/federation/inquiries', () =>
        json({ content: [], page: 0, size: 20, totalElements: 0, totalPages: 0, hasNext: false }),
      ),
    );
    renderPage(<AdminInquiriesListPage />);

    expect(await screen.findAllByText('조건에 맞는 문의가 없습니다.')).toHaveLength(1);
  });
});

describe('1:1 문의 상세 — 모바일', () => {
  it('접수 — 답변 작성을 누르면 상태를 바꾸고, 바가 사라지며 답변 칸으로 초점이 간다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminInquiryDetailPage inquiryId={7} />);
    expect(await screen.findByText('이준호 (20269102) · 2026.12.27 14:20')).toBeInTheDocument();
    expect(within(await screen.findByRole('region')).getAllByRole('button').map((button) => button.textContent)).toEqual([
      '종료',
      '답변 작성',
    ]);

    await user.click(screen.getByRole('button', { name: '답변 작성' }));

    await waitFor(async () => expect(await answerInput()).toHaveFocus());
    expect(queryBar()).not.toBeInTheDocument();
    expect(changes).toEqual([
      { path: '/admin/federation/inquiries/7/status', body: { status: 'IN_PROGRESS', version: 3 } },
    ]);
    // 글을 쓰는 동안에도 종료는 남는다.
    expect(screen.getByRole('button', { name: '종료' })).toBeInTheDocument();
  });

  it('접수 — 답변 작성을 시작하지 못하면 까닭을 바 안에 보이고, 나중에 다른 관리자가 시작한 폼으로 초점이 튀지 않는다', async () => {
    server.use(
      http.patch('*/admin/federation/inquiries/7/status', () =>
        HttpResponse.json({ ok: false, message: '권한이 없습니다.', data: null }, { status: 403 }),
      ),
    );
    const user = userEvent.setup();
    const queryClient = renderPage(<AdminInquiryDetailPage inquiryId={7} />);

    await user.click(await screen.findByRole('button', { name: '답변 작성' }));

    expect(await within(screen.getByRole('region')).findByRole('alert')).toHaveTextContent('권한이 없습니다.');

    inquiry = { ...inquiry, status: 'IN_PROGRESS' };
    await act(() => queryClient.invalidateQueries());
    expect(await answerInput()).not.toHaveFocus();
  });

  it('답변중인 문의를 열면 바 없이 폼이 보이고 초점을 옮기지 않는다', async () => {
    inquiry = makeInquiry({ status: 'IN_PROGRESS' });
    renderPage(<AdminInquiryDetailPage inquiryId={7} />);

    expect(await answerInput()).not.toHaveFocus();
    expect(queryBar()).not.toBeInTheDocument();
  });

  it('답변중 — 화면 폭이 바뀌어도 쓰던 글과 초점이 남고, 등록하면 바뀐 상태가 적힌 첫 줄로 초점이 간다', async () => {
    inquiry = makeInquiry({ status: 'IN_PROGRESS' });
    const user = userEvent.setup();
    renderPage(<AdminInquiryDetailPage inquiryId={7} />);
    await user.type(await answerInput(), '평일 저녁에 쓸 수 있어요.');

    resizeTo(true);
    resizeTo(false);

    expect(await answerInput()).toHaveValue('평일 저녁에 쓸 수 있어요.');
    expect(await answerInput()).toHaveFocus();
    await user.click(screen.getByRole('button', { name: '답변 등록' }));
    expect(await screen.findByRole('button', { name: '답변 수정' })).toBeInTheDocument();
    // 초점이 body 로 떨어져도 body 안에는 같은 글자가 있다 — body 가 아닌지 먼저 본다.
    await waitFor(() => expect(document.body).not.toHaveFocus());
    expect(document.activeElement).toHaveTextContent('이준호 (20269102) · 2026.12.27 14:20 답변완료');
  });

  it('답변완료 — 바에서 답변 수정을 두 번 두드려도 폼의 버튼이 눌리지 않고, 그 뒤에는 고친 글이 저장된다', async () => {
    inquiry = makeInquiry({ status: 'ANSWERED', answer: ANSWER });
    const user = userEvent.setup();
    renderPage(<AdminInquiryDetailPage inquiryId={7} />);
    await user.click(await screen.findByRole('button', { name: '답변 수정' }));
    expect(await answerInput()).toHaveFocus();
    expect(queryBar()).not.toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: '저장' }));
    await user.click(screen.getByRole('button', { name: '종료' }));
    await user.click(screen.getByRole('button', { name: '취소' }));
    expect(changes).toEqual([]);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(await answerInput()).toBeInTheDocument();

    passDoubleTapWindow();
    await user.type(await answerInput(), ' 신청서를 내 주세요.');
    await user.click(screen.getByRole('button', { name: '저장' }));
    await waitFor(() =>
      expect(changes).toEqual([
        { path: '/admin/federation/inquiries/7/answer', body: { content: '평일 저녁에 쓸 수 있어요. 신청서를 내 주세요.' } },
      ]),
    );
  });

  it('종료 — 화면 폭이 바뀌어도 열린 창과 적던 사유가 남는다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminInquiryDetailPage inquiryId={7} />);
    await user.click(await screen.findByRole('button', { name: '종료' }));
    await user.type(await screen.findByRole('textbox', { name: /종료 사유/ }), '전화로 안내함');

    resizeTo(true);
    expect(screen.getByRole('textbox', { name: /종료 사유/ })).toHaveValue('전화로 안내함');
    resizeTo(false);
    expect(screen.getByRole('textbox', { name: /종료 사유/ })).toHaveValue('전화로 안내함');
  });

  it('종료 — 막 열린 창은 바깥을 눌러도 닫히지 않고, 그 뒤에는 닫힌다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminInquiryDetailPage inquiryId={7} />);
    await user.click(await screen.findByRole('button', { name: '종료' }));
    await screen.findByRole('dialog');
    // Radix 는 창을 연 누름을 바깥 누름으로 받지 않으려고 다음 틱에 듣기 시작한다.
    await act(() => new Promise((resolve) => setTimeout(resolve, 0)));

    fireEvent.pointerDown(document.body);
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    passDoubleTapWindow();
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('종료 — 막 열린 창의 확정은 무시하고, 사유와 함께 종료하면 바뀐 상태가 적힌 첫 줄로 초점이 간다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminInquiryDetailPage inquiryId={7} />);
    await user.click(await screen.findByRole('button', { name: '종료' }));
    const dialog = within(await screen.findByRole('dialog'));
    await user.click(dialog.getByRole('button', { name: '종료' }));
    expect(changes).toEqual([]);

    passDoubleTapWindow();
    await user.type(dialog.getByRole('textbox', { name: /종료 사유/ }), '전화로 안내함');
    await user.click(dialog.getByRole('button', { name: '종료' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(changes).toEqual([
      {
        path: '/admin/federation/inquiries/7/status',
        body: { status: 'CLOSED', closedReason: '전화로 안내함', version: 3 },
      },
    ]);
    expect(queryBar()).not.toBeInTheDocument();
    expect(screen.getByText('전화로 안내함')).toBeInTheDocument();
    await waitFor(() => expect(document.body).not.toHaveFocus());
    expect(document.activeElement).toHaveTextContent('이준호 (20269102) · 2026.12.27 14:20 종료');
  });

  it('종료 — 창을 연 뒤 기기 시계가 뒤로 맞춰져도 확정이 눌린다', async () => {
    const user = userEvent.setup();
    renderPage(<AdminInquiryDetailPage inquiryId={7} />);
    await user.click(await screen.findByRole('button', { name: '종료' }));
    const dialog = within(await screen.findByRole('dialog'));

    vi.setSystemTime(Date.now() - 60_000);
    await user.type(dialog.getByRole('textbox', { name: /종료 사유/ }), '전화로 안내함');
    await user.click(dialog.getByRole('button', { name: '종료' }));

    await waitFor(() => expect(changes).toHaveLength(1));
  });
});
