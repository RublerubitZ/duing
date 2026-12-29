import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setupServer } from 'msw/node';
import { http } from 'msw';

import type { AdminPromotionSummary } from '@duing/types';

import { AdminPromotionsListPage } from '@/app/admin/promotions/_pages/AdminPromotionsListPage';

import {
  failure,
  noContent,
  openDelete,
  openSheet,
  pageOf,
  passDoubleTapWindow,
  press,
  renderPage,
  restorePhone,
  setDesktop,
  stubPhone,
} from '../managedListKit';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** 홍보 배너 목록의 모바일(768px 미만) 모양 — 한 줄 목록·관리 시트·상태 알약. */
const promotion = (id: number, title: string, overrides: Partial<AdminPromotionSummary> = {}): AdminPromotionSummary => ({
  id, title, subtitle: null, bannerImageUrl: null, linkUrl: null, club: null, displayOrder: id, active: true,
  startAt: null, endAt: null, renderMode: 'SYSTEM_COMPOSED', createdBy: { id: 9, name: '총동연' },
  createdAt: '2026-12-01T01:00:00Z', updatedAt: '2026-12-01T01:00:00Z', tag: null, ctaLabel: null, emoji: null,
  palette: 'INK', imageAltText: null, notice: null, linkType: 'NONE', ...overrides,
});

let promotions: AdminPromotionSummary[] = [];
let activeParams: (string | null)[] = [];
let deletedIds: string[] = [];
const server = setupServer(
  http.get('*/admin/promotions', ({ request }) => {
    const active = new URL(request.url).searchParams.get('active');
    activeParams.push(active);
    return pageOf(promotions.filter((each) => active === null || String(each.active) === active), request);
  }),
  http.delete('*/admin/promotions/:id', ({ params }) => {
    deletedIds.push(String(params.id));
    promotions = promotions.filter((each) => each.id !== Number(params.id));
    return noContent();
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(async () => {
  await stubPhone();
  promotions = [
    promotion(1, '겨울 공연', {
      club: { id: 3, name: '새벽별' }, linkType: 'CLUB', bannerImageUrl: 'https://img.example.com/1.png',
      startAt: '2026-12-01T00:00:00', endAt: '2026-12-31T23:59:00',
    }),
    promotion(2, '신입 모집 안내', { startAt: '2027-01-02T00:00:00' }),
    promotion(3, '가을 박람회', {
      endAt: '2026-10-01T00:00:00', renderMode: 'FULL_BLEED_IMAGE',
      bannerImageUrl: 'https://img.example.com/3.png', imageAltText: '가을 박람회 안내',
    }),
    promotion(4, '내린 배너', { active: false }),
  ];
  activeParams = [];
  deletedIds = [];
});
afterEach(() => {
  server.resetHandlers();
  restorePhone();
});
afterAll(() => server.close());

const listBox = () => screen.getByRole('group', { name: '배너 목록' });
const DELETE_TITLE = '배너를 삭제할까요?';

describe('홍보 배너 목록 — 모바일', () => {
  it('줄에 연결 대상·노출 기간·순서와 상태 배지가 있다', async () => {
    renderPage(<AdminPromotionsListPage />);

    const live = await screen.findByRole('link', { name: /겨울 공연/ });
    expect(live).toHaveAttribute('href', '/admin/promotions/1/edit');
    expect(live).toHaveTextContent('겨울 공연 새벽별 · 12/1 00:00 ~ 12/31 23:59 · 순서 1 노출중');
    expect(screen.getByRole('link', { name: /신입 모집 안내/ })).toHaveTextContent('큐레이션 · 1/2 00:00 ~ 무기한 · 순서 2 예정');
    expect(screen.getByRole('link', { name: /가을 박람회/ })).toHaveTextContent('즉시 ~ 10/1 00:00 · 순서 3 종료');
    const inactive = screen.getByRole('link', { name: /내린 배너/ });
    expect(inactive).toHaveTextContent('상시 · 순서 4 비활성');
    expect(within(inactive).getByRole('img', { name: '이미지 없음' })).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('시트에 유형·등록자·등록일이 있다', async () => {
    renderPage(<AdminPromotionsListPage />);
    const sheet = await openSheet('가을 박람회');
    expect(sheet).toHaveAccessibleDescription('FULL_BLEED · 총동연 · 2026.12.01 등록');
    expect(within(sheet).getByRole('link', { name: /^수정/ })).toHaveAttribute('href', '/admin/promotions/3/edit');
  });

  it('상태 알약을 누르면 그 상태만 받고, 넓은 화면에서는 고른 값이 셀렉트에 남는다', async () => {
    renderPage(<AdminPromotionsListPage />);
    await screen.findByRole('link', { name: /겨울 공연/ });
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();

    await userEvent.click(screen.getByRole('button', { name: '비활성' }));
    await waitFor(() => expect(within(listBox()).getAllByRole('link')).toHaveLength(1));
    expect(activeParams).toEqual([null, 'false']);
    expect(screen.getByRole('button', { name: '비활성' })).toHaveAttribute('aria-pressed', 'true');

    setDesktop(true);
    expect(screen.getByRole('combobox')).toHaveDisplayValue('비활성');
    expect(screen.queryByRole('button', { name: '비활성' })).not.toBeInTheDocument();
  });

  it('삭제에 실패하면 까닭을 확인 창에 보이고, 다시 눌러 성공하면 초점이 목록으로 간다', async () => {
    server.use(http.delete('*/admin/promotions/:id', () => failure('홍보 배너를 찾을 수 없습니다.', 404), { once: true }));
    renderPage(<AdminPromotionsListPage />);
    const confirm = await openDelete(await openSheet('내린 배너'), DELETE_TITLE);
    passDoubleTapWindow();
    await press(confirm, '삭제');
    expect(await within(confirm).findByRole('alert')).toHaveTextContent('홍보 배너를 찾을 수 없습니다.');

    await press(confirm, '삭제');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deletedIds).toEqual(['4']);
    await waitFor(() => expect(within(listBox()).queryByText('내린 배너')).not.toBeInTheDocument());
    expect(listBox()).toHaveFocus();
  });
});
