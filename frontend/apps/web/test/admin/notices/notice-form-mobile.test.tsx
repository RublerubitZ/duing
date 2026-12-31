import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { act, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { NoticeDetail } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { AdminNoticeEditPage } from '@/app/admin/notices/_pages/AdminNoticeEditPage';
import { AdminNoticeNewPage } from '@/app/admin/notices/_pages/AdminNoticeNewPage';

const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, replace: vi.fn(), refresh: vi.fn() }),
  useParams: () => ({ noticeId: '7' }),
}));
// Tiptap 은 jsdom 에서 돌지 않는다 — 본문은 값만 오가는 칸으로 둔다.
vi.mock('@/app/_components/NoticeRichEditorLazy', () => ({
  NoticeRichEditorLazy: ({ value, onChange }: { value: string; onChange: (html: string) => void }) => (
    <textarea aria-label="본문" value={value} onChange={(event) => onChange(event.target.value)} />
  ),
}));

/** 공지 작성·수정의 모바일(768px 미만) 모양 — 접는 행사 정보, 카테고리 옆 만료일, 아래 고정 바. 데스크탑은 notice-form.test.tsx. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const COVER_URL = 'https://files.duings.com/notice/cover/1.png';
const EVENT_ERROR = '공지 행사 정보가 올바르지 않습니다: 종료 일시가 시작 일시보다 빠를 수 없습니다.';

const makeNotice = (overrides: Partial<NoticeDetail> = {}): NoticeDetail => ({
  id: 7, title: '동아리방 정기 점검 안내', summary: '1월 둘째 주에 점검합니다.', content: '<p>점검 안내</p>',
  coverImageUrl: COVER_URL, linkUrl: null, category: 'GENERAL', tags: ['점검'], visibility: 'PUBLIC',
  clubScopeRole: null, targetClubIds: [], notifyOnPublish: false, pinned: false, expiresAt: null,
  createdAt: '2026-12-20T01:00:00Z', updatedAt: '2026-12-20T01:00:00Z', contentFormat: 'HTML',
  owningClubId: null, clubName: null, eventInfo: null, ...overrides,
});

let notice = makeNotice();
let saves: Array<{ method: string; body: unknown }> = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();
const save = async (request: Request, response: Response) => {
  saves.push({ method: request.method, body: await request.json() });
  return response;
};
const server = setupServer(
  http.get('*/admin/clubs', () =>
    HttpResponse.json({
      ok: true, message: null,
      data: { content: [], page: 0, size: 100, totalElements: 0, totalPages: 0, hasNext: false },
    }),
  ),
  http.get('*/admin/notices/7', () => HttpResponse.json({ ok: true, message: null, data: notice })),
  http.post('*/files', () =>
    HttpResponse.json({ ok: true, message: null, data: { storageKey: 'notice/cover/1.png', url: COVER_URL } }, { status: 201 }),
  ),
  http.post('*/admin/notices', ({ request }) =>
    save(request, HttpResponse.json({ ok: true, message: null, data: 7 }, { status: 201 })),
  ),
  http.patch('*/admin/notices/7', ({ request }) => save(request, new HttpResponse(null, { status: 204 }))),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  notice = makeNotice();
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
const resizeTo = (desktop: boolean) => {
  isDesktop = desktop;
  act(() => widthListeners.forEach((notify) => notify()));
};
const field = (label: string | RegExp) => screen.getByLabelText<HTMLInputElement>(label);
const type = (label: string | RegExp, value: string) => fireEvent.change(field(label), { target: { value } });
const eventToggle = () => screen.getByRole('button', { name: /^행사 정보/ });
const saveBar = () => screen.getByRole('region', { name: '공지 저장' });
const uploadCover = () =>
  userEvent.upload(screen.getByTestId('image-uploader-input'), new File(['cover'], 'cover.png', { type: 'image/png' }));

describe('공지 작성 — 모바일', () => {
  it('대표 이미지가 없으면 바에 까닭을 적고, 올리면 사라지며 발행할 수 있다', async () => {
    renderPage(<AdminNoticeNewPage />);

    const publish = within(saveBar()).getByRole('button', { name: '발행하기' });
    expect(publish).toBeDisabled();
    expect(within(saveBar()).getByText('대표 이미지를 올리면 발행할 수 있어요')).toBeInTheDocument();
    // 저장 버튼은 화면에 하나뿐이고, 폼 안에 있어 Enter 제출도 그대로다.
    expect(screen.getAllByRole('button', { name: '발행하기' })).toEqual([publish]);
    expect(publish.closest('form')).not.toBeNull();
    expect(publish).toHaveAttribute('type', 'submit');

    await uploadCover();
    await waitFor(() => expect(publish).toBeEnabled());
    expect(within(saveBar()).queryByText(/대표 이미지를 올리면/)).toBeNull();
  });

  it.each([
    ['모바일', false],
    ['데스크탑', true],
  ])('%s — 접힌 행사 정보와 만료일까지 같은 내용으로 보낸다', async (_name, desktop) => {
    isDesktop = desktop;
    renderPage(<AdminNoticeNewPage />);
    await uploadCover();
    type(/^제목/, '동아리 박람회');
    type(/^요약/, '중앙광장에서 엽니다.');
    type('본문', '<p>안내</p>');
    if (!desktop) await userEvent.click(eventToggle());
    type('시작 일시', '2027-03-10T10:00');
    type('장소', '중앙광장');
    type(/^만료일/, '2027-03-12');
    await userEvent.click(screen.getByRole('checkbox', { name: '상단 고정' }));
    if (!desktop) {
      await userEvent.click(eventToggle());
      expect(eventToggle()).toHaveAttribute('aria-expanded', 'false');
      expect(eventToggle()).toHaveAccessibleName('행사 정보 (선택) 입력 2개');
    }
    const publish = screen.getByRole('button', { name: '발행하기' });
    await waitFor(() => expect(publish).toBeEnabled());
    await userEvent.click(publish);

    await waitFor(() => expect(push).toHaveBeenCalledWith('/admin/notices/7/edit'));
    expect(saves).toEqual([
      {
        method: 'POST',
        body: {
          title: '동아리 박람회', summary: '중앙광장에서 엽니다.', content: '<p>안내</p>', contentFormat: 'HTML',
          coverImageUrl: COVER_URL, linkUrl: null, category: 'GENERAL', tags: [], visibility: 'PUBLIC',
          clubScopeRole: null, targetClubIds: [], pinned: true, expiresAt: '2027-03-12T23:59', notifyOnPublish: false,
          eventStartAt: '2027-03-10T10:00', eventEndAt: null, location: '중앙광장', host: null, audience: null,
        },
      },
    ]);
  });

  it('행사 정보는 빈 채로 접혀 있고, 접힌 칸이 브라우저 검증에 걸리면 펼친다', () => {
    renderPage(<AdminNoticeNewPage />);

    expect(eventToggle()).toHaveAttribute('aria-expanded', 'false');
    expect(eventToggle()).toHaveAccessibleName('행사 정보 (선택) 일시, 장소, 주최');
    const panel = document.getElementById(eventToggle().getAttribute('aria-controls') ?? '');
    expect(panel).toHaveClass('max-md:hidden');
    expect(panel).toContainElement(field('시작 일시'));

    fireEvent.invalid(field('시작 일시'));
    expect(eventToggle()).toHaveAttribute('aria-expanded', 'true');
    expect(panel).not.toHaveClass('max-md:hidden');
  });

  it('화면을 돌려도 쓰던 칸의 값과 초점이 남고, 만료일은 자리만 옮긴다', async () => {
    isDesktop = true;
    renderPage(<AdminNoticeNewPage />);
    expect(screen.queryByRole('button', { name: /^행사 정보/ })).toBeNull();
    type(/^만료일/, '2027-03-12');
    const categorySelect = field('카테고리');
    expect(categorySelect.closest('div')).not.toContainElement(field(/^만료일/));
    const locationInput = field('장소');
    await userEvent.type(locationInput, '중앙광장');

    resizeTo(false);
    // 넓은 화면에서 쓰던 행사 칸이 좁아지며 접히면 초점이 사라진다.
    expect(eventToggle()).toHaveAttribute('aria-expanded', 'true');
    expect(field('장소')).toBe(locationInput);
    expect(locationInput).toHaveFocus();
    expect(locationInput).toHaveValue('중앙광장');
    expect(field('카테고리')).toBe(categorySelect);
    expect(categorySelect.closest('div')).toContainElement(field(/^만료일/));
    expect(field(/^만료일/)).toHaveValue('2027-03-12');

    resizeTo(true);
    expect(locationInput).toHaveFocus();
    expect(field(/^만료일/)).toHaveValue('2027-03-12');
    expect(screen.queryByRole('region', { name: '공지 저장' })).toBeNull();
    expect(screen.getAllByRole('button', { name: '발행하기' })).toHaveLength(1);
  });

  it('쓰던 글이 있으면 다른 메뉴로 나가기 전에 묻는다', async () => {
    renderPage(
      <>
        <a href="/admin/clubs">동아리 관리</a>
        <AdminNoticeNewPage />
      </>,
    );
    type(/^제목/, '쓰던 공지');
    fireEvent.click(screen.getByRole('link', { name: '동아리 관리' }));
    expect(await screen.findByRole('dialog', { name: '저장하지 않은 변경이 있어요' })).toBeInTheDocument();
  });
});

describe('공지 수정 — 모바일', () => {
  it('행사 정보가 하나라도 있으면 펼친 채로 열고, 이미지를 지우면 까닭을 저장으로 적는다', async () => {
    notice = makeNotice({ eventInfo: { startAt: null, endAt: null, location: null, host: '총동아리연합회', audience: null } });
    renderPage(<AdminNoticeEditPage />);

    expect(await screen.findByRole('button', { name: /^행사 정보/ })).toHaveAttribute('aria-expanded', 'true');
    expect(field('주최')).toHaveValue('총동아리연합회');

    await userEvent.click(screen.getByRole('button', { name: '제거' }));
    expect(within(saveBar()).getByText('대표 이미지를 올리면 저장할 수 있어요')).toBeInTheDocument();
    expect(within(saveBar()).getByRole('button', { name: '수정 저장' })).toBeDisabled();
  });

  it('저장하는 동안 버튼을 잠그고, 실패 문구는 바에만 뜬다', async () => {
    let finish = () => {};
    const held = new Promise<void>((resolve) => {
      finish = resolve;
    });
    server.use(
      http.patch('*/admin/notices/7', async ({ request }) => {
        await held;
        return save(request, HttpResponse.json({ ok: false, message: EVENT_ERROR, data: null }, { status: 400 }));
      }),
    );
    renderPage(<AdminNoticeEditPage />);
    const saveButton = await screen.findByRole('button', { name: '수정 저장' });
    await userEvent.click(eventToggle());
    type('시작 일시', '2027-03-10T10:00');
    type('종료 일시', '2027-03-09T10:00');
    await userEvent.click(saveButton);
    await waitFor(() => expect(saveButton).toBeDisabled());
    await userEvent.click(saveButton);
    finish();

    expect(await within(saveBar()).findByRole('alert')).toHaveTextContent(EVENT_ERROR);
    expect(screen.getAllByText(EVENT_ERROR)).toHaveLength(1);
    expect(saveButton).toBeEnabled();
    expect(saves).toHaveLength(1);
    expect(push).not.toHaveBeenCalled();
  });
});
