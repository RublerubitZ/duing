import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setupServer } from 'msw/node';
import { http } from 'msw';

import type { AdminGlobalEventSummary, GlobalEventCategoryStats } from '@duing/types';

import { AdminGlobalEventsListPage } from '@/app/admin/global-events/_pages/AdminGlobalEventsListPage';

import {
  failure,
  json,
  noContent,
  openDelete,
  openSheet,
  pageOf,
  passDoubleTapWindow,
  press,
  renderPage,
  restorePhone,
  stubPhone,
} from '../managedListKit';

vi.mock('next/link', () => ({
  default: ({ href, children, ...rest }: { href: string; children: ReactNode; [key: string]: unknown }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));

/** 글로벌 이벤트 목록의 모바일(768px 미만) 모양 — 시작 날짜가 앞에 오는 한 줄 목록과 접는 카테고리 분포. */
const globalEvent = (
  id: number,
  title: string,
  startAt: string,
  endAt: string,
  overrides: Partial<AdminGlobalEventSummary> = {},
): AdminGlobalEventSummary => ({
  id, title, startAt, endAt, location: null, category: 'FAIR', createdById: 9,
  createdAt: '2026-08-01T01:00:00Z', updatedAt: '2026-08-01T01:00:00Z', ...overrides,
});

let events: AdminGlobalEventSummary[] = [];
let distribution: GlobalEventCategoryStats = { FAIR: 0, FESTIVAL: 0, APPLICATION: 0, CONTEST: 0, UNION: 0, OTHER: 0 };
let listRequests: URLSearchParams[] = [];
let deletedIds: string[] = [];
const server = setupServer(
  http.get('*/admin/global-events/category-stats', () => json({ distribution })),
  http.get('*/admin/global-events', ({ request }) => {
    listRequests.push(new URL(request.url).searchParams);
    return pageOf(events, request);
  }),
  http.delete('*/admin/global-events/:id', ({ params }) => {
    deletedIds.push(String(params.id));
    events = events.filter((each) => each.id !== Number(params.id));
    return noContent();
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(async () => {
  await stubPhone();
  events = [
    globalEvent(1, '동아리 박람회', '2026-09-08T10:00:00', '2026-09-08T17:30:00', { location: '성산홀' }),
    globalEvent(2, '가을 축제', '2026-10-05T18:00:00', '2026-10-07T22:00:00', { category: 'FESTIVAL' }),
    globalEvent(3, '해넘이 행사', '2025-12-31T20:00:00', '2026-01-01T01:00:00', { category: 'UNION' }),
  ];
  distribution = { FAIR: 8, FESTIVAL: 1, APPLICATION: 0, CONTEST: 0, UNION: 0, OTHER: 1 };
  listRequests = [];
  deletedIds = [];
});
afterEach(() => {
  server.resetHandlers();
  restorePhone();
});
afterAll(() => server.close());

const listBox = () => screen.getByRole('group', { name: '이벤트 목록' });

describe('글로벌 이벤트 목록 — 모바일', () => {
  it('하루짜리는 시작 날짜·요일과 시각을, 여러 날이면 끝 날짜까지 보인다', async () => {
    renderPage(<AdminGlobalEventsListPage />);

    const oneDay = await screen.findByRole('link', { name: /동아리 박람회/ });
    expect(oneDay).toHaveAttribute('href', '/admin/global-events/1/edit');
    expect(oneDay).toHaveTextContent('9.8 화 동아리 박람회 박람회 · 10:00 ~ 17:30 · 성산홀');
    expect(screen.getByRole('link', { name: /가을 축제/ })).toHaveTextContent(
      /^10\.5 월 가을 축제 축제·공연 · 18:00부터 10월 7일까지$/,
    );
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('올해가 아니면 연도를 적고, 해를 넘겨 끝나면 끝에도 적는다', async () => {
    renderPage(<AdminGlobalEventsListPage />);
    expect(await screen.findByRole('link', { name: /해넘이 행사/ })).toHaveTextContent(
      /^12\.31 2025년 해넘이 행사 총동연 행사 · 20:00부터 2026년 1월 1일까지$/,
    );
  });

  it('시트에 시작부터 끝까지가 있고, 삭제에 성공하면 초점이 목록으로 간다', async () => {
    renderPage(<AdminGlobalEventsListPage />);
    const sheet = await openSheet('가을 축제');
    expect(sheet).toHaveAccessibleDescription('2026.10.05 18:00 ~ 2026.10.07 22:00');
    expect(within(sheet).getByRole('link', { name: /^수정/ })).toHaveAttribute('href', '/admin/global-events/2/edit');

    const confirm = await openDelete(sheet, '이벤트 삭제');
    passDoubleTapWindow();
    await press(confirm, '삭제');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deletedIds).toEqual(['2']);
    await waitFor(() => expect(within(listBox()).queryByText('가을 축제')).not.toBeInTheDocument());
    expect(listBox()).toHaveFocus();
  });

  it('카테고리와 검색으로 거른다', async () => {
    renderPage(<AdminGlobalEventsListPage />);
    await screen.findByRole('link', { name: /동아리 박람회/ });
    await userEvent.selectOptions(screen.getByRole('combobox'), 'FESTIVAL');
    await userEvent.type(screen.getByRole('textbox'), '축제');
    await userEvent.click(screen.getByRole('button', { name: '검색' }));
    await waitFor(() => {
      expect(listRequests.at(-1)?.get('category')).toBe('FESTIVAL');
      expect(listRequests.at(-1)?.get('keyword')).toBe('축제');
    });
  });
});

describe('카테고리 분포 — 모바일', () => {
  const toggle = () => screen.findByRole('button', { name: /^카테고리 분포/ });
  const panel = (button: HTMLElement) => document.getElementById(button.getAttribute('aria-controls') ?? '');

  it('접힌 줄에 합계가 보이고, 누르면 펼친다', async () => {
    renderPage(<AdminGlobalEventsListPage />);
    const button = await toggle();
    await waitFor(() => expect(button).toHaveTextContent('총 10건'));
    // OTHER 는 10% — 경고 기준(15%)에 못 미친다.
    expect(button).not.toHaveTextContent('기타 비율 높음');
    expect(button).toHaveAttribute('aria-expanded', 'false');
    // jsdom 에는 CSS 가 없어 숨김은 클래스로 본다.
    expect(panel(button)).toHaveClass('max-md:hidden');

    await userEvent.click(button);
    expect(button).toHaveAttribute('aria-expanded', 'true');
    expect(panel(button)).not.toHaveClass('max-md:hidden');
  });

  it('기타가 많으면 접힌 줄에도 알린다', async () => {
    distribution = { ...distribution, OTHER: 3 };
    renderPage(<AdminGlobalEventsListPage />);
    const button = await toggle();
    await waitFor(() => expect(button).toHaveTextContent('총 12건 · 기타 비율 높음'));
  });

  it('받지 못하면 접힌 줄에 알리고, 펼치면 다시 시도할 수 있다', async () => {
    server.use(http.get('*/admin/global-events/category-stats', () => failure('일시적인 오류입니다.', 500), { once: true }));
    renderPage(<AdminGlobalEventsListPage />);
    const button = await toggle();
    await waitFor(() => expect(button).toHaveTextContent('불러오지 못했어요'));
    await userEvent.click(button);
    await userEvent.click(screen.getByRole('button', { name: '다시 시도' }));
    await waitFor(() => expect(button).toHaveTextContent('총 10건'));
  });
});
