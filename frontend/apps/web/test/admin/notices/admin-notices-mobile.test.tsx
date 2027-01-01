import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setupServer } from 'msw/node';
import { http } from 'msw';

import type { AdminNoticeSummary } from '@duing/types';

import { AdminNoticesListPage } from '@/app/admin/notices/_pages/AdminNoticesListPage';

import {
  closeSheet,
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

/** 공지 목록의 모바일(768px 미만) 모양 — 한 줄 목록·관리 시트·접는 필터. 데스크탑 표는 admin-notices-list.test.tsx. */
const notice = (id: number, title: string, overrides: Partial<AdminNoticeSummary> = {}): AdminNoticeSummary => ({
  id, title, category: 'GENERAL', visibility: 'PUBLIC', pinned: false, notifyOnPublish: false,
  expiresAt: null, createdAt: '2026-05-27T01:00:00Z', ...overrides,
});

let notices: AdminNoticeSummary[] = [];
let listRequests: URLSearchParams[] = [];
let deletedIds: string[] = [];
const server = setupServer(
  http.get('*/admin/notices', ({ request }) => {
    const params = new URL(request.url).searchParams;
    listRequests.push(params);
    return pageOf(notices, request);
  }),
  http.delete('*/admin/notices/:id', ({ params }) => {
    deletedIds.push(String(params.id));
    notices = notices.filter((each) => each.id !== Number(params.id));
    return noContent();
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(async () => {
  await stubPhone();
  notices = [
    notice(1, '2026 가을 동아리 박람회 안내', { category: 'FAIR', pinned: true, notifyOnPublish: true, expiresAt: '2027-01-15T23:59:00' }),
    notice(2, '분실물 보관 안내', { visibility: 'CLUB_SCOPED' }),
  ];
  listRequests = [];
  deletedIds = [];
});
afterEach(() => {
  server.resetHandlers();
  restorePhone();
});
afterAll(() => server.close());

const listBox = () => screen.getByRole('group', { name: '공지 목록' });
const DELETE_TITLE = '공지를 삭제할까요?';

describe('공지 목록 — 모바일', () => {
  it('줄을 누르면 수정으로 가고, 표에 있던 값은 줄에 있다', async () => {
    renderPage(<AdminNoticesListPage />);

    const pinnedRow = await screen.findByRole('link', { name: /박람회 안내/ });
    expect(pinnedRow).toHaveAttribute('href', '/admin/notices/1/edit');
    expect(within(pinnedRow).getByRole('img', { name: '고정' })).toBeInTheDocument();
    expect(pinnedRow).toHaveTextContent('박람회 · 전체 공개 · 2026.05.27 · 만료 2027.01.15');

    const plainRow = screen.getByRole('link', { name: /분실물 보관 안내/ });
    expect(plainRow).toHaveTextContent('일반 · 특정 동아리 · 2026.05.27');
    expect(plainRow).not.toHaveTextContent('만료');
    expect(within(plainRow).queryByRole('img')).not.toBeInTheDocument();
    // ⋯ 는 링크 밖에 있다 — 링크 안에 버튼을 두면 누를 곳이 겹친다.
    expect(within(plainRow).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('시트에는 알림 발송 여부와 수정·삭제가 있다', async () => {
    renderPage(<AdminNoticesListPage />);

    const sheet = await openSheet('2026 가을 동아리 박람회 안내');
    expect(sheet).toHaveAccessibleDescription('알림 발송');
    expect(within(sheet).getByRole('link', { name: /^수정/ })).toHaveAttribute('href', '/admin/notices/1/edit');
    await closeSheet(sheet);
    expect(screen.getByRole('button', { name: '2026 가을 동아리 박람회 안내 관리' })).toHaveFocus();

    expect(await openSheet('분실물 보관 안내')).toHaveAccessibleDescription('알림 미발송');
  });

  it('삭제를 취소하면 시트로 돌아오고, 성공하면 둘 다 닫고 초점은 목록으로 간다', async () => {
    renderPage(<AdminNoticesListPage />);
    const sheet = await openSheet('분실물 보관 안내');

    const canceled = await openDelete(sheet, DELETE_TITLE);
    passDoubleTapWindow();
    await press(canceled, '취소');
    await waitFor(() => expect(canceled).not.toBeInTheDocument());
    expect(sheet).toBeInTheDocument();
    await waitFor(() => expect(within(sheet).getByRole('button', { name: /^삭제/ })).toHaveFocus());

    passDoubleTapWindow();
    const confirm = await openDelete(sheet, DELETE_TITLE);
    // 막 뜬 창의 확정은 두 번 두드린 것으로 보고 흘려보낸다.
    await press(confirm, '삭제');
    expect(deletedIds).toEqual([]);
    passDoubleTapWindow();
    await press(confirm, '삭제');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deletedIds).toEqual(['2']);
    await waitFor(() => expect(screen.queryByText('분실물 보관 안내')).not.toBeInTheDocument());
    expect(listBox()).toHaveFocus();
  });

  it('삭제에 실패하면 까닭을 확인 창에 보이고 시트도 그대로 둔다', async () => {
    server.use(http.delete('*/admin/notices/:id', () => failure('공지를 찾을 수 없습니다.', 404)));
    renderPage(<AdminNoticesListPage />);
    const sheet = await openSheet('분실물 보관 안내');
    const confirm = await openDelete(sheet, DELETE_TITLE);
    passDoubleTapWindow();
    await press(confirm, '삭제');

    expect(await within(confirm).findByRole('alert')).toHaveTextContent('공지를 찾을 수 없습니다.');
    expect(sheet).toBeInTheDocument();
  });

  it('마지막 하나를 지워도 빈 목록 문구가 뜬 목록 상자에 초점이 있다', async () => {
    notices = [notice(2, '분실물 보관 안내')];
    renderPage(<AdminNoticesListPage />);
    const confirm = await openDelete(await openSheet('분실물 보관 안내'), DELETE_TITLE);
    passDoubleTapWindow();
    await press(confirm, '삭제');

    expect(await within(listBox()).findByText('조건에 맞는 공지가 없습니다.')).toBeInTheDocument();
    expect(listBox()).toHaveFocus();
  });

  it('시트를 연 채 화면이 넓어지면 시트만 사라지고, 다시 좁혀도 저절로 열리지 않는다', async () => {
    renderPage(<AdminNoticesListPage />);
    await openDelete(await openSheet('분실물 보관 안내'), DELETE_TITLE);

    setDesktop(true);
    expect(screen.queryByRole('dialog', { name: '분실물 보관 안내' })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: DELETE_TITLE })).toBeInTheDocument();
    expect(screen.getByRole('table', { hidden: true })).toBeInTheDocument();
    setDesktop(false);
    expect(screen.queryByRole('dialog', { name: '분실물 보관 안내' })).not.toBeInTheDocument();
  });

  it('쪽을 넘기면 초점이 목록 상자에 남는다', async () => {
    notices = Array.from({ length: 21 }, (_, index) => notice(index + 1, `공지${index + 1}`));
    renderPage(<AdminNoticesListPage />);
    await userEvent.click(await screen.findByRole('button', { name: '다음' }));

    expect(await screen.findByRole('button', { name: '공지21 관리' })).toBeInTheDocument();
    expect(listBox()).toHaveFocus();
  });
});

describe('공지 필터 — 모바일', () => {
  it('접혀 있어도 걸린 조건 수가 보이고, 두 칸을 펼쳐 바꾸면 조건이 걸린다', async () => {
    renderPage(<AdminNoticesListPage />);
    await screen.findByRole('link', { name: /분실물/ });
    const toggle = screen.getByRole('button', { name: '필터' });
    const scope = screen.getByRole('combobox');
    const expired = screen.getByRole('checkbox', { name: '만료 포함' });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    // jsdom 에는 CSS 가 없어 숨김은 클래스로 본다.
    expect(scope).toHaveClass('max-md:hidden');
    const controlled = (toggle.getAttribute('aria-controls') ?? '').split(' ').map((id) => document.getElementById(id));
    expect(controlled).toEqual([scope, expired.closest('label')]);

    await userEvent.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    controlled.forEach((field) => expect(field).not.toHaveClass('max-md:hidden'));

    await userEvent.selectOptions(scope, 'PUBLIC');
    expect(screen.getByRole('button', { name: '필터 1개 적용됨' })).toBeInTheDocument();
    await userEvent.click(expired);
    expect(screen.getByRole('button', { name: '필터 2개 적용됨' })).toBeInTheDocument();
    await waitFor(() => {
      expect(listRequests.at(-1)?.get('visibility')).toBe('PUBLIC');
      expect(listRequests.at(-1)?.get('includeExpired')).toBe('true');
    });
  });

  it('검색은 돋보기를 눌러야 걸린다', async () => {
    renderPage(<AdminNoticesListPage />);
    await userEvent.type(await screen.findByRole('searchbox'), '박람회');
    expect(listRequests.at(-1)?.get('keyword')).toBeNull();
    await userEvent.click(screen.getByRole('button', { name: '검색' }));
    await waitFor(() => expect(listRequests.at(-1)?.get('keyword')).toBe('박람회'));
  });
});
