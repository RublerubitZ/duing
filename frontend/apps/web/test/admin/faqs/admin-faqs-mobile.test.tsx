import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { setupServer } from 'msw/node';
import { http } from 'msw';
import { z } from 'zod';

import type { AdminFederationFaqSummary } from '@duing/types';

import { AdminFaqListPage } from '@/app/admin/faqs/_pages/AdminFaqListPage';

import {
  closeSheet,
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

/** FAQ 목록의 모바일(768px 미만) 모양 — 한 줄 목록과 관리 시트(순서·고정·공개·삭제). 데스크탑 표는 admin-faq-list.test.tsx. */
const faq = (id: number, question: string, overrides: Partial<AdminFederationFaqSummary> = {}): AdminFederationFaqSummary => ({
  id, categoryId: 1, categoryName: '동아리', question, answer: `${question} 답변`,
  pinned: false, published: true, sortOrder: id, viewCount: 0, helpfulCount: 0, notHelpfulCount: 0,
  updatedAt: '2026-11-02T01:00:00Z', ...overrides,
});

const updateBody = z.object({
  categoryId: z.number(), question: z.string(), answer: z.string(), pinned: z.boolean(), published: z.boolean(),
});
const reorderBody = z.object({ orderedIds: z.array(z.number()) });

let faqs: AdminFederationFaqSummary[] = [];
let updates: (z.infer<typeof updateBody> & { id: number })[] = [];
let reorders: number[][] = [];
let deletedIds: number[] = [];
/** 전체 목록(순서 옮기기용, size 500) 요청 수. */
let fullListRequests = 0;

// 서버의 정렬 그대로 — 고정이 먼저, 그다음 순서, 같으면 최근 것.
const sorted = () =>
  [...faqs].sort((a, b) => Number(b.pinned) - Number(a.pinned) || a.sortOrder - b.sortOrder || b.id - a.id);

const listFaqs = (request: Request) => {
  const params = new URL(request.url).searchParams;
  const published = params.get('published');
  const matched = sorted().filter(
    (each) =>
      (published === null || String(each.published) === published) && each.question.includes(params.get('keyword') ?? ''),
  );
  return pageOf(matched, request);
};
const isFullList = (request: Request) => new URL(request.url).searchParams.get('size') === '500';

const server = setupServer(
  http.get('*/admin/federation/faqs', ({ request }) => {
    if (isFullList(request)) fullListRequests += 1;
    return listFaqs(request);
  }),
  http.get('*/federation/faq-categories', () => json([{ id: 1, name: '동아리', sortOrder: 0 }, { id: 2, name: '시설', sortOrder: 1 }])),
  http.put('*/admin/federation/faqs/order', async ({ request }) => {
    const { orderedIds } = reorderBody.parse(await request.json());
    reorders.push(orderedIds);
    faqs = faqs.map((each) => ({ ...each, sortOrder: orderedIds.indexOf(each.id) }));
    return noContent();
  }),
  http.patch('*/admin/federation/faqs/:id', async ({ request, params }) => {
    const id = Number(params.id);
    const body = updateBody.parse(await request.json());
    updates.push({ id, ...body });
    faqs = faqs.map((each) => (each.id === id ? { ...each, ...body } : each));
    return noContent();
  }),
  http.delete('*/admin/federation/faqs/:id', ({ params }) => {
    deletedIds.push(Number(params.id));
    faqs = faqs.filter((each) => each.id !== Number(params.id));
    return noContent();
  }),
);

beforeAll(() => server.listen({ onUnhandledRequest: 'error' }));
beforeEach(async () => {
  await stubPhone();
  faqs = [
    faq(1, '가입 방법', { pinned: true, viewCount: 12 }),
    faq(2, '회비 문의', { helpfulCount: 2, notHelpfulCount: 5, viewCount: 30 }),
    faq(3, '시설 예약', { published: false, categoryId: 2, categoryName: '시설', helpfulCount: 5, notHelpfulCount: 2 }),
    faq(4, '탈퇴 방법'),
  ];
  updates = [];
  reorders = [];
  deletedIds = [];
  fullListRequests = 0;
});
afterEach(() => {
  server.resetHandlers();
  restorePhone();
});
afterAll(() => server.close());

const listBox = () => screen.getByRole('group', { name: 'FAQ 목록' });
const itemOf = (sheet: HTMLElement, name: string) => within(sheet).getByRole('button', { name: new RegExp(`^${name} `) });
/** 순서를 옮길 수 있을 때까지(전체 목록을 받을 때까지) 기다린다. */
const movable = (sheet: HTMLElement, name: string, position: number) =>
  waitFor(() => expect(itemOf(sheet, name)).toHaveTextContent(`지금 ${position}번째`));
const expectBlocked = async (sheet: HTMLElement, name: string, reason: string) => {
  await waitFor(() => expect(itemOf(sheet, name)).toHaveTextContent(reason));
  expect(itemOf(sheet, name)).toHaveAttribute('aria-disabled', 'true');
  await userEvent.click(itemOf(sheet, name));
  expect(reorders).toEqual([]);
};

describe('FAQ 목록 — 모바일', () => {
  it('줄에 고정·비공개·카테고리·조회 수가 있고, 아쉬워요가 더 많을 때만 피드백 수가 보인다', async () => {
    renderPage(<AdminFaqListPage />);

    const pinnedRow = await screen.findByRole('link', { name: /가입 방법/ });
    expect(pinnedRow).toHaveAttribute('href', '/admin/faqs/1/edit');
    expect(pinnedRow).toHaveTextContent('고정 가입 방법 동아리 · 조회 12');
    expect(pinnedRow).not.toHaveTextContent('비공개');

    expect(screen.getByRole('link', { name: /회비 문의/ })).toHaveTextContent('동아리 · 조회 30 · 도움 2 · 아쉬워요 5');
    const hiddenRow = screen.getByRole('link', { name: /시설 예약/ });
    expect(hiddenRow).toHaveTextContent('비공개 시설 예약 시설 · 조회 0');
    expect(hiddenRow).not.toHaveTextContent('아쉬워요');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('시트에 피드백 수와 수정일, 여섯 가지 할 일이 있다', async () => {
    renderPage(<AdminFaqListPage />);
    const sheet = await openSheet('회비 문의');

    expect(sheet).toHaveAccessibleDescription('도움됐어요 2 · 아쉬워요 5 · 2026.11.02 수정');
    expect(within(sheet).getByRole('link', { name: /^수정/ })).toHaveAttribute('href', '/admin/faqs/2/edit');
    ['위로 이동', '아래로 이동', '고정', '비공개 전환', '삭제'].forEach((name) =>
      expect(itemOf(sheet, name)).toBeInTheDocument(),
    );
  });

  it('공개 필터는 알약이고, 누르면 조건이 걸린다', async () => {
    renderPage(<AdminFaqListPage />);
    await screen.findByRole('link', { name: /가입 방법/ });
    const pill = screen.getByRole('button', { name: '비공개', pressed: false });
    await userEvent.click(pill);

    expect(pill).toHaveAttribute('aria-pressed', 'true');
    await waitFor(() => expect(within(listBox()).getAllByRole('link')).toHaveLength(1));
  });
});

describe('FAQ 순서 옮기기 — 모바일', () => {
  it('시트를 열어 둔 채 여러 칸을 이어서 옮기고, 옮긴 자리를 알린다', async () => {
    renderPage(<AdminFaqListPage />);
    const sheet = await openSheet('탈퇴 방법');
    const status = within(sheet).getByRole('status');
    expect(status).toBeEmptyDOMElement();

    await movable(sheet, '위로 이동', 4);
    await userEvent.click(itemOf(sheet, '위로 이동'));
    await waitFor(() => expect(status).toHaveTextContent('3번째로 옮겼어요'));
    await movable(sheet, '위로 이동', 3);
    // 잠겼다 풀려도 초점이 그 자리에 있다 — 이어서 누를 수 있다.
    expect(itemOf(sheet, '위로 이동')).toHaveFocus();
    await userEvent.click(itemOf(sheet, '위로 이동'));
    await waitFor(() => expect(status).toHaveTextContent('2번째로 옮겼어요'));

    // 둘째 요청은 첫째가 반영된 순서에서 계산한다.
    expect(reorders).toEqual([[1, 2, 4, 3], [1, 4, 2, 3]]);
    expect(sheet).toBeInTheDocument();
  });

  it('옮긴 뒤 전체 목록을 다시 받는 동안에는 잠긴다', async () => {
    renderPage(<AdminFaqListPage />);
    const sheet = await openSheet('탈퇴 방법');
    await movable(sheet, '위로 이동', 4);

    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/admin/federation/faqs', async ({ request }) => {
        if (isFullList(request)) await held;
        return listFaqs(request);
      }),
    );
    await userEvent.click(itemOf(sheet, '위로 이동'));
    await waitFor(() => expect(within(sheet).getByRole('status')).toHaveTextContent('3번째로 옮겼어요'));
    expect(itemOf(sheet, '위로 이동')).toHaveTextContent('순서를 불러오는 중이에요');
    await userEvent.click(itemOf(sheet, '위로 이동'));
    expect(reorders).toHaveLength(1);

    release();
    await movable(sheet, '위로 이동', 3);
  });

  it('다음 쪽으로 넘어가도 시트가 열려 있고, 닫으면 초점은 목록으로 간다', async () => {
    faqs = Array.from({ length: 21 }, (_, index) => faq(index + 1, `질문${index + 1}`));
    renderPage(<AdminFaqListPage />);
    const sheet = await openSheet('질문20');
    await movable(sheet, '아래로 이동', 20);
    await userEvent.click(itemOf(sheet, '아래로 이동'));

    await movable(sheet, '위로 이동', 21);
    // 시트 뒤의 목록은 접근성 트리에서 빠져 있다.
    await waitFor(() => expect(screen.queryByRole('link', { name: /질문20/, hidden: true })).not.toBeInTheDocument());
    await closeSheet(sheet);
    expect(listBox()).toHaveFocus();
  });

  it('맨 위·맨 아래에서는 잠긴다', async () => {
    renderPage(<AdminFaqListPage />);
    const top = await openSheet('가입 방법');
    await expectBlocked(top, '위로 이동', '맨 위예요');
    await closeSheet(top);
    await expectBlocked(await openSheet('탈퇴 방법'), '아래로 이동', '맨 아래예요');
  });

  it('고정한 것과 고정하지 않은 것은 맞바꿔도 자리가 그대로라 잠근다', async () => {
    renderPage(<AdminFaqListPage />);
    const pinned = await openSheet('가입 방법');
    await expectBlocked(pinned, '아래로 이동', '고정한 FAQ 중 맨 아래예요');
    await closeSheet(pinned);
    await expectBlocked(await openSheet('회비 문의'), '위로 이동', '고정한 FAQ 바로 아래예요');
  });

  it('필터가 걸려 있으면 까닭을 적고 잠근다', async () => {
    renderPage(<AdminFaqListPage />);
    await userEvent.click(await screen.findByRole('button', { name: '공개' }));
    await waitFor(() => expect(screen.queryByText('시설 예약')).not.toBeInTheDocument());
    const sheet = await openSheet('탈퇴 방법');
    await expectBlocked(sheet, '위로 이동', '필터를 해제하면 순서를 바꿀 수 있어요');
    expect(itemOf(sheet, '비공개 전환')).not.toHaveAttribute('aria-disabled', 'true');
  });

  it('전체 목록을 받지 못하면 순서만 잠기고 나머지는 된다', async () => {
    server.use(
      http.get('*/admin/federation/faqs', ({ request }) =>
        isFullList(request) ? failure('일시적인 오류입니다.', 500) : listFaqs(request),
      ),
    );
    renderPage(<AdminFaqListPage />);
    const sheet = await openSheet('탈퇴 방법');
    await expectBlocked(sheet, '위로 이동', '순서를 불러오지 못했어요');
    await userEvent.click(itemOf(sheet, '고정'));
    await waitFor(() => expect(updates).toHaveLength(1));
  });

  it('500건이 넘으면 잠근다', async () => {
    faqs = Array.from({ length: 501 }, (_, index) => faq(index + 1, `질문${index + 1}`));
    renderPage(<AdminFaqListPage />);
    await expectBlocked(await openSheet('질문2'), '위로 이동', 'FAQ가 많아 여기서는 순서를 바꿀 수 없어요');
  });

  it('실패하면 까닭을 시트 안에만 보이고, 닫으면 지운다', async () => {
    server.use(
      http.put('*/admin/federation/faqs/order', () => failure('정렬 대상 FAQ 목록이 현재 목록과 일치하지 않습니다.', 400)),
    );
    renderPage(<AdminFaqListPage />);
    const sheet = await openSheet('탈퇴 방법');
    await movable(sheet, '위로 이동', 4);
    await userEvent.click(itemOf(sheet, '위로 이동'));

    expect(await within(sheet).findByRole('alert')).toHaveTextContent('정렬 대상 FAQ 목록이 현재 목록과 일치하지 않습니다.');
    expect(screen.getAllByText(/정렬 대상 FAQ/)).toHaveLength(1);
    expect(within(sheet).getByRole('status')).toBeEmptyDOMElement();
    await closeSheet(sheet);
    expect(screen.queryByText(/정렬 대상 FAQ/)).not.toBeInTheDocument();
  });
});

describe('FAQ 고정·공개·삭제 — 모바일', () => {
  it('고정에 성공하면 시트를 닫고 초점은 목록으로 간다', async () => {
    renderPage(<AdminFaqListPage />);
    const sheet = await openSheet('회비 문의');
    await userEvent.click(itemOf(sheet, '고정'));

    await waitFor(() => expect(sheet).not.toBeInTheDocument());
    expect(updates).toEqual([
      { id: 2, categoryId: 1, question: '회비 문의', answer: '회비 문의 답변', pinned: true, published: true },
    ]);
    await waitFor(() => expect(listBox()).toHaveFocus());
    await waitFor(() => expect(screen.getByRole('link', { name: /회비 문의/ })).toHaveTextContent('고정'));
  });

  it('바꾼 뒤 목록을 다시 받는 동안에는 잠긴다 — 옛 값이 나가면 방금 한 변경이 되돌아간다', async () => {
    renderPage(<AdminFaqListPage />);
    const first = await openSheet('회비 문의');
    await waitFor(() => expect(fullListRequests).toBe(1));
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.get('*/admin/federation/faqs', async ({ request }) => {
        await held;
        return listFaqs(request);
      }),
    );
    await userEvent.click(itemOf(first, '비공개 전환'));
    await waitFor(() => expect(first).not.toBeInTheDocument());
    passDoubleTapWindow();

    const second = await openSheet('회비 문의');
    expect(itemOf(second, '고정')).toHaveTextContent('목록을 다시 불러오는 중이에요');
    await userEvent.click(itemOf(second, '고정'));
    release();
    await waitFor(() => expect(itemOf(second, '공개 전환')).not.toHaveAttribute('aria-disabled'));
    await userEvent.click(itemOf(second, '고정'));
    await waitFor(() => expect(updates.map(({ pinned, published }) => [pinned, published])).toEqual([[false, false], [true, false]]));
  });

  it('필터가 걸린 채 두 번 바꿔도 화면에 보이는 값에서 뒤집는다', async () => {
    renderPage(<AdminFaqListPage />);
    // 필터 없는 목록과 전체 목록을 먼저 받아 둔다 — 필터를 걸면 전체 목록은 이때 값으로 남는다.
    await screen.findByRole('link', { name: /회비 문의/ });
    await waitFor(() => expect(fullListRequests).toBe(1));
    await userEvent.type(screen.getByRole('searchbox'), '회비');
    await userEvent.click(screen.getByRole('button', { name: '검색' }));
    await waitFor(() => expect(within(listBox()).getAllByRole('link')).toHaveLength(1));

    const first = await openSheet('회비 문의');
    await userEvent.click(itemOf(first, '비공개 전환'));
    await waitFor(() => expect(screen.getByRole('link', { name: /회비 문의/ })).toHaveTextContent('비공개'));
    await waitFor(() => expect(first).not.toBeInTheDocument());
    await waitFor(() => expect(listBox()).toHaveFocus());
    passDoubleTapWindow();

    const second = await openSheet('회비 문의');
    await userEvent.click(itemOf(second, '공개 전환'));
    await waitFor(() => expect(updates.map((each) => each.published)).toEqual([false, true]));
    expect(fullListRequests).toBe(1);
  });

  it('필터가 걸린 채 다시 받은 목록에서 빠지면 시트를 닫는다 — 전체 목록의 낡은 값으로 바꾸지 않는다', async () => {
    const queryClient = renderPage(<AdminFaqListPage />);
    await screen.findByRole('link', { name: /회비 문의/ });
    await waitFor(() => expect(fullListRequests).toBe(1));
    await userEvent.click(screen.getByRole('button', { name: '공개' }));
    await waitFor(() => expect(screen.queryByText('시설 예약')).not.toBeInTheDocument());
    const sheet = await openSheet('회비 문의');

    // 다른 관리자가 비공개로 바꿨다.
    faqs = faqs.map((each) => (each.id === 2 ? { ...each, published: false } : each));
    await act(() => queryClient.invalidateQueries());
    await waitFor(() => expect(sheet).not.toBeInTheDocument());
  });

  it('처리하는 동안 시트가 닫히지 않고 모든 항목이 잠긴다', async () => {
    let release = () => {};
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.patch('*/admin/federation/faqs/:id', async () => {
        await held;
        return failure('FAQ를 찾을 수 없습니다.', 404);
      }),
    );
    renderPage(<AdminFaqListPage />);
    const sheet = await openSheet('회비 문의');
    await userEvent.click(itemOf(sheet, '비공개 전환'));

    await waitFor(() => expect(itemOf(sheet, '비공개 전환')).toHaveAttribute('aria-disabled', 'true'));
    ['수정', '위로 이동', '아래로 이동', '고정', '삭제'].forEach((name) =>
      expect(itemOf(sheet, name)).toHaveAttribute('aria-disabled', 'true'),
    );
    await userEvent.keyboard('{Escape}');
    expect(sheet).toBeInTheDocument();

    release();
    expect(await within(sheet).findByRole('alert')).toHaveTextContent('FAQ를 찾을 수 없습니다.');
    expect(within(sheet).getByRole('link', { name: /^수정/ })).toBeInTheDocument();
  });

  it('삭제에 성공하면 시트와 확인 창을 닫고 초점은 목록으로 간다', async () => {
    renderPage(<AdminFaqListPage />);
    const confirm = await openDelete(await openSheet('탈퇴 방법'), 'FAQ를 삭제할까요?');
    // 막 뜬 창의 확정은 두 번 두드린 것으로 보고 흘려보낸다.
    await press(confirm, '삭제');
    expect(deletedIds).toEqual([]);
    passDoubleTapWindow();
    await press(confirm, '삭제');

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(deletedIds).toEqual([4]);
    await waitFor(() => expect(within(listBox()).queryByText('탈퇴 방법')).not.toBeInTheDocument());
    expect(listBox()).toHaveFocus();
  });
});

describe('FAQ 카테고리 관리 — 모바일', () => {
  it('화면 폭이 바뀌어도 적던 이름이 남는다', async () => {
    renderPage(<AdminFaqListPage />);
    await userEvent.click(await screen.findByRole('button', { name: /카테고리 관리/ }));
    await userEvent.type(screen.getByPlaceholderText('새 카테고리 이름'), '행사');

    setDesktop(true);
    expect(screen.getByRole('table')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('새 카테고리 이름')).toHaveValue('행사');
    setDesktop(false);
    expect(screen.getByPlaceholderText('새 카테고리 이름')).toHaveValue('행사');
  });

  it('막 뜬 카테고리 삭제 창의 삭제는 흘려보낸다', async () => {
    const removed: string[] = [];
    server.use(
      http.delete('*/admin/federation/faq-categories/:id', ({ params }) => {
        removed.push(String(params.id));
        return noContent();
      }),
    );
    renderPage(<AdminFaqListPage />);
    await userEvent.click(await screen.findByRole('button', { name: /카테고리 관리/ }));
    await userEvent.click(await screen.findByRole('button', { name: "'시설' 카테고리 삭제" }));
    const dialog = await screen.findByRole('dialog', { name: '카테고리를 삭제할까요?' });
    await press(dialog, '삭제');
    expect(removed).toEqual([]);
    passDoubleTapWindow();
    await press(dialog, '삭제');
    await waitFor(() => expect(removed).toEqual(['2']));
  });
});
