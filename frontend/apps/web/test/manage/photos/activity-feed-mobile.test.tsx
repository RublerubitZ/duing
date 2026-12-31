import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { setupServer } from 'msw/node';
import { http, HttpResponse } from 'msw';

import type { ClubHeroActivity, ClubPhoto, ManagedClub } from '@duing/types';
import { createApiClient } from '@duing/api';
import { ApiClientProvider } from '@duing/hooks';

import { closestEdge } from '@/app/manage/clubs/[clubId]/photos/_components/ActivityHeroSection';
import ClubPhotosPage from '@/app/manage/clubs/[clubId]/photos/page';
import { ManageMobileHeader } from '@/app/manage/_components/ManageMobileHeader';

vi.mock('next/navigation', () => ({
  usePathname: () => '/manage/clubs/1/photos',
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), refresh: vi.fn() }),
}));

/** 활동 피드의 모바일(768px 미만) 모양 — 한 줄에 하나씩인 카드·버튼 자리·막 열린 창. 저장 규칙과 데스크탑은 같은 폴더의 다른 테스트. */
const apiClient = createApiClient({ baseUrl: 'http://localhost:8080/api/v1' });
const json = (data: unknown) => HttpResponse.json({ ok: true, message: null, data });

const CLUB: ManagedClub = {
  clubId: 1, clubName: '두잉', logoUrl: null, myRole: 'LEADER', centralClub: false, activeRecruitmentCount: 0,
};
const makeHero = (slot: number): ClubHeroActivity => ({
  id: slot, clubPhotoId: slot * 10, storageKey: `key/${slot}.jpg`, caption: null, width: null, height: null,
  title: `제목${slot}`, description: `설명${slot}`, displayOrder: slot,
});
const makePhoto = (id: number): ClubPhoto => ({
  id, storageKey: `photo/${id}.jpg`, caption: null, width: null, height: null, displayOrder: id,
});

let requests: string[] = [];
let isDesktop = false;
const widthListeners = new Set<() => void>();
const record = async ({ request }: { request: Request }) => {
  requests.push(`${request.method} ${new URL(request.url).pathname.replace('/api/v1/clubs/1', '')} ${await request.text()}`.trim());
  return json(null);
};
const server = setupServer(
  http.get('*/leader/clubs/me/managed', () => json([CLUB])),
  http.get('*/clubs/1/photos', () => json([makePhoto(10), makePhoto(40)])),
  http.get('*/clubs/1/hero-activities', () => json([makeHero(1), makeHero(3)])),
  http.get('*/clubs/1/recruitments', () => json([])),
  http.get('*/clubs/1/facility-bookings', () => json([])),
  http.get('*/notifications/unread-count', () => json({ count: 0 })),
  http.patch('*/clubs/1/hero-activities/:id', record),
  http.delete('*/clubs/1/hero-activities/:id', record),
  http.delete('*/clubs/1/photos/:id', record),
  http.patch('*/clubs/1/photos/:id', record),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(() => {
  // 막 열린 창은 누름을 흘려보낸다 — 시계만 가짜로 두고 넘긴다(타이머까지 바꾸면 msw 가 멈춘다).
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-29T12:00:00+09:00') });
  requests = [];
  isDesktop = false;
  vi.stubGlobal('matchMedia', (query: string) => ({
    matches: query.includes('min-width') && isDesktop,
    media: query,
    addEventListener: (_type: string, listener: () => void) => widthListeners.add(listener),
    removeEventListener: (_type: string, listener: () => void) => widthListeners.delete(listener),
  }));
});
afterEach(() => {
  cleanup();
  passDoubleTapWindow();
  fireEvent.click(document.body);
  server.resetHandlers();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  widthListeners.clear();
});
afterAll(() => server.close());

const passDoubleTapWindow = () => vi.setSystemTime(Date.now() + 400);

async function renderPage() {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const params = Promise.resolve({ clubId: '1' });
  await act(async () => {
    render(
      <QueryClientProvider client={queryClient}>
        <ApiClientProvider client={apiClient}>
          <ManageMobileHeader club={CLUB} onOpenMenu={() => undefined} />
          <ClubPhotosPage params={params} />
        </ApiClientProvider>
      </QueryClientProvider>,
    );
    await params;
  });
  await screen.findByText('등록 2/6');
}

/** 카드의 이름 줄에서 카드 전체를 찾는다. */
const card = (slot: number) => {
  const cardElement = screen.getByText(`대표 활동 ${slot}`, { selector: 'p' }).closest<HTMLElement>('.max-md\\:bg-white');
  if (!cardElement) throw new Error(`대표 활동 ${slot} 카드가 없다`);
  return within(cardElement);
};
/** 전체 활동 사진의 같은 이름 버튼들 — 첫째(10번)는 대표 활동으로 쓰이고, 둘째(40번)는 아니다. */
const photoButtons = (name: string) => screen.getAllByRole('button', { name });

describe('활동 피드 — 모바일', () => {
  it('헤더가 요약을 대신하고, 카드마다 이름과 버튼이 순서대로 놓인다', async () => {
    await renderPage();

    expect(screen.getByText('대표 활동 사진과 소개')).toBeInTheDocument();
    expect(screen.getByText('학생 화면에는 세로 사진으로 보여요')).toBeInTheDocument();
    expect(card(1).getAllByRole('button').map((button) => button.getAttribute('aria-label') ?? button.textContent)).toEqual([
      '드래그하여 순서 변경', '비우기', '사진 교체', '저장',
    ]);
    // 빈 칸은 몇 번째 자리인지 이름에 든 버튼 하나뿐이다.
    expect(card(2).getAllByRole('button')).toEqual([card(2).getByRole('button', { name: '2번 슬롯 사진 선택' })]);
  });

  it('고친 제목만 저장하고, 화면을 돌려도 적던 글이 남는다', async () => {
    await renderPage();
    fireEvent.change(card(1).getByRole('textbox', { name: '제목' }), { target: { value: '봄 해커톤' } });

    isDesktop = true;
    act(() => widthListeners.forEach((listener) => listener()));
    expect(screen.queryByText('대표 활동 1', { selector: 'p' })).not.toBeInTheDocument();
    isDesktop = false;
    act(() => widthListeners.forEach((listener) => listener()));

    expect(card(1).getByRole('textbox', { name: '제목' })).toHaveValue('봄 해커톤');
    fireEvent.click(card(1).getByRole('button', { name: '저장' }));
    await waitFor(() => expect(requests).toEqual(['PATCH /hero-activities/1 {"title":"봄 해커톤"}']));
  });

  it('막 열린 비우기 확인 창과 사진 고르기 창은 두 번째 두드림을 흘려보낸다', async () => {
    await renderPage();
    fireEvent.click(card(1).getByRole('button', { name: '비우기' }));
    const confirm = within(await screen.findByRole('dialog', { name: '이 대표 활동을 비울까요?' })).getByRole('button', { name: '비우기' });
    fireEvent.click(confirm);
    expect(confirm).toBeEnabled();
    passDoubleTapWindow();
    fireEvent.click(screen.getByRole('button', { name: '취소' }));
    passDoubleTapWindow();
    expect(requests).toEqual([]);

    fireEvent.click(card(1).getByRole('button', { name: '사진 교체' }));
    const picker = await screen.findByRole('dialog', { name: '대표 활동 사진 선택' });
    const freePhoto = within(picker).getAllByRole('button', { name: '이 사진 선택' })[0]!;
    fireEvent.click(freePhoto);
    expect(picker).toBeInTheDocument();
    passDoubleTapWindow();
    fireEvent.click(freePhoto);
    await waitFor(() => expect(requests).toEqual(['PATCH /hero-activities/1 {"clubPhotoId":40}']));
  });

  it('사진 교체가 실패하면 창이 닫힌 뒤 목록 위에서 알린다', async () => {
    server.use(
      http.patch('*/clubs/1/hero-activities/:id', () =>
        HttpResponse.json({ ok: false, message: '이미 쓰인 사진입니다', data: null }, { status: 409 })),
    );
    await renderPage();
    fireEvent.click(card(3).getByRole('button', { name: '사진 교체' }));
    const picker = await screen.findByRole('dialog', { name: '대표 활동 사진 선택' });
    passDoubleTapWindow();
    fireEvent.click(within(picker).getByRole('button', { name: '이 사진 선택' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('이미 쓰인 사진입니다');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('삭제와 캡션 창도 막 열린 동안은 눌리지 않고, 그 뒤에는 한 번만 나간다', async () => {
    await renderPage();
    fireEvent.click(photoButtons('사진 삭제')[1]!);
    const confirm = within(await screen.findByRole('dialog', { name: '이 사진을 삭제할까요?' })).getByRole('button', { name: '삭제' });
    fireEvent.click(confirm);
    passDoubleTapWindow();
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(requests).toEqual(['DELETE /photos/40']);

    passDoubleTapWindow();
    fireEvent.click(photoButtons('캡션 편집')[0]!);
    const captionDialog = await screen.findByRole('dialog', { name: '캡션 편집' });
    fireEvent.click(within(captionDialog).getByRole('button', { name: '취소' }));
    expect(captionDialog).toBeInTheDocument();
  });

  it('대표로 지정은 사진 밖에 있고, 못 누르는 까닭이 읽히며, 누르면 첫 빈 칸이 열린다', async () => {
    await renderPage();
    const [used, free] = photoButtons('대표로 지정');

    expect(used).toBeDisabled();
    expect(used).toHaveAccessibleDescription('이미 대표 활동으로 사용 중인 사진이에요.');
    expect(free!.closest('.group')).toBeNull();
    fireEvent.click(free!);
    expect(card(2).getByRole('textbox', { name: '제목' })).toBeInTheDocument();
    expect(card(2).queryByRole('button', { name: '비우기' })).not.toBeInTheDocument();
  });
});

describe('대표 활동을 끌어 놓을 자리 — 모바일', () => {
  const rect = (top: number, height: number) => ({ top, height, bottom: top + height, left: 16, right: 374, width: 358 });
  // 실제 화면의 높이 — 채운 카드 503, 빈 칸 130, 사이 12.
  const CARDS = { filled2: rect(0, 503), empty3: rect(515, 130), filled4: rect(657, 503), empty5: rect(1172, 130) };
  const droppableContainers = Object.keys(CARDS).map((id) => ({
    id, key: id, disabled: false, data: { current: {} }, node: { current: null }, rect: { current: null },
  }));
  /** 4번 카드를 집어 끄는 중 — 끌려다니는 것은 56px 한 줄이다. */
  const cardUnder = (lineTop: number) =>
    closestEdge({
      active: { id: 'filled4', data: { current: {} }, rect: { current: { initial: null, translated: null } } },
      collisionRect: rect(lineTop, 56),
      droppableRects: new Map(Object.entries(CARDS)),
      droppableContainers,
      pointerCoordinates: null,
    })[0]?.id;

  it('건드리기만 하면 제자리고, 빈 칸에 걸치면 빈 칸이다', () => {
    expect(cardUnder(657)).toBe('filled4');
    expect(cardUnder(600)).toBe('empty3');
    expect(cardUnder(440)).toBe('filled2');
  });

  it('키보드는 위끝이나 아래끝을 맞춰 움직인다', () => {
    expect(cardUnder(515)).toBe('empty3');
    expect(cardUnder(1246)).toBe('empty5');
  });
});
